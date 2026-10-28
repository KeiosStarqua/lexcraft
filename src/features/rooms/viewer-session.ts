import {
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  createStubDictionary,
  decodePlayableBoardShare,
  END_GAME_AFTER_MS,
  type AvatarId,
  type Board,
  type GameState,
  type RoomConfig,
  type RoomView,
} from '@/core'
import {
  EMPTY_DRAFT,
  sessionReducer,
  type PlayAction,
  type PlaySession,
} from '@/features/play/session'

/**
 * Viewer adapter (plan section 7). The server never sends a `GameState`, only a
 * `RoomView`; this turns a view into the shapes the single-device play screens
 * already consume (`PlaySession`, `GameState`) so the board, rack, score bar and
 * staging reducer are reused unchanged. Nothing here knows a rule.
 *
 * Two games are built from one view:
 * - the *viewer* game (`toViewerSession`): `currentPlayerIndex` is the viewer's
 *   own seat, so `currentRack` and the staging reducer read the viewer's rack.
 *   Other seats have empty racks, the bag is blank placeholders.
 * - the *table* game (`toTableGame`): the real `currentPlayerIndex`, for the
 *   score bar and the game-over panel.
 */

const registry = createDefaultCellTypeRegistry()
const dictionary = createStubDictionary() // never consulted: the server validates words

let cachedBoard: { readonly key: string; readonly board: Board } | null = null

/**
 * The room's board, built from its config. The last result is cached so the
 * same `Board` object comes back for every snapshot (the Phaser view redraws
 * only when the board identity changes).
 */
export function roomBoard(config: RoomConfig): Board {
  const key = config.boardPayload ?? ''
  if (cachedBoard?.key === key) return cachedBoard.board
  let board = createDefaultBoard()
  if (config.boardPayload !== undefined) {
    const decoded = decodePlayableBoardShare(config.boardPayload)
    if (decoded.ok) board = decoded.board
  }
  cachedBoard = { key, board }
  return board
}

export const roomCellTypes = registry

function buildGame(view: RoomView, currentPlayerIndex: number): GameState | null {
  const { game } = view
  if (game === null) return null
  const players = [...view.players].sort((a, b) => a.seat - b.seat)
  return {
    board: roomBoard(view.config),
    letters: game.letters,
    bag: Array.from({ length: game.bagCount }, () => ''),
    racks: players.map((player) => (player.seat === view.mySeat ? [...view.myRack] : [])),
    languages: view.config.languages,
    players: players.map((player) => ({ id: player.seat, name: player.nickname, score: player.score ?? 0 })),
    currentPlayerIndex,
    status: view.status === 'playing' ? 'in-progress' : 'finished',
    passStreak: game.passStreak,
    winners: game.winners,
    env: { dictionary, cellTypes: registry, random: Math.random },
  }
}

const identity = (length: number): number[] => Array.from({ length }, (_, index) => index)

/** Viewer-centric session with an empty draft; `null` while the room has no game. */
export function toViewerSession(view: RoomView): PlaySession | null {
  const game = buildGame(view, view.mySeat)
  if (game === null) return null
  return {
    game,
    draft: EMPTY_DRAFT,
    rackOrder: identity(view.myRack.length),
    lastMove: view.game?.lastMove ?? null,
    error: null,
    handoff: false,
  }
}

/** The game as the table sees it (real current player), for the score bar and game over. */
export function toTableGame(view: RoomView): GameState | null {
  return buildGame(view, view.game?.currentPlayerIndex ?? 0)
}

/**
 * Avatar id per player of the table game (same seat order as `toTableGame`'s
 * `players`), `null` for a seat with no avatar. Feeds the score bar and game over.
 */
export function tableAvatars(view: RoomView): (AvatarId | null)[] {
  return [...view.players].sort((a, b) => a.seat - b.seat).map((player) => player.avatar)
}

export function isMyTurn(view: RoomView): boolean {
  return view.status === 'playing' && view.game !== null && view.game.currentPlayerIndex === view.mySeat
}

/** Name of the player whose turn it is. */
export function currentPlayerName(view: RoomView): string | null {
  if (view.game === null) return null
  return view.players.find((player) => player.seat === view.game?.currentPlayerIndex)?.nickname ?? null
}

const sameItems = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((item, index) => item === b[index])

// ---------------------------------------------------------------- staging state

export interface OnlineState {
  readonly view: RoomView
  readonly session: PlaySession
}

export type OnlineEvent =
  | { readonly type: 'view'; readonly view: RoomView }
  | { readonly type: 'stage'; readonly action: PlayAction }
  | { readonly type: 'local-error'; readonly message: string }

/**
 * A fresh snapshot arrived. The staged tiles survive if nothing under them
 * changed (same board, same rack, still my turn), so an opponent's connection
 * blip (which bumps `version`) does not wipe a half-built word. Anything else
 * resets the draft; the rack order is kept while the rack is the same.
 */
export function reconcile(prev: PlaySession, view: RoomView): PlaySession | null {
  const next = toViewerSession(view)
  if (next === null) return null
  const sameBoard = sameItems(prev.game.letters, next.game.letters)
  const prevRack = prev.game.racks[prev.game.currentPlayerIndex] ?? []
  const sameRack = sameItems(prevRack, view.myRack)
  const game = sameBoard ? { ...next.game, letters: prev.game.letters } : next.game
  if (sameBoard && sameRack && isMyTurn(view)) {
    return { ...prev, game, lastMove: next.lastMove }
  }
  return {
    ...next,
    game,
    rackOrder: sameRack ? prev.rackOrder : next.rackOrder,
    error: null,
  }
}

export function createOnlineState(view: RoomView): OnlineState | null {
  const session = toViewerSession(view)
  return session === null ? null : { view, session }
}

export function onlineReducer(state: OnlineState, event: OnlineEvent): OnlineState {
  switch (event.type) {
    case 'view': {
      const session = reconcile(state.session, event.view)
      return session === null ? { ...state, view: event.view } : { view: event.view, session }
    }
    case 'stage': {
      // Shuffling only reorders the local display, so it is allowed on any turn.
      if (event.action.type !== 'shuffle' && !isMyTurn(state.view)) return state
      // `play`, `exchange` and `pass` are messages online, never reducer cases.
      if (['play', 'exchange', 'pass', 'continue'].includes(event.action.type)) return state
      return { ...state, session: sessionReducer(state.session, event.action) }
    }
    case 'local-error':
      return { ...state, session: { ...state.session, error: event.message } }
  }
}

// ---------------------------------------------------------------- Q3 presence

export interface AwayPlayer {
  readonly seat: number
  readonly nickname: string
}

/** Other players who have been disconnected for at least `END_GAME_AFTER_MS` (Q3: the others may End game). */
export function awayPlayers(view: RoomView, now: number): AwayPlayer[] {
  if (view.status !== 'playing') return []
  return view.players
    .filter(
      (player) =>
        player.seat !== view.mySeat &&
        !player.connected &&
        player.disconnectedAt !== null &&
        now - player.disconnectedAt >= END_GAME_AFTER_MS,
    )
    .map(({ seat, nickname }) => ({ seat, nickname }))
}
