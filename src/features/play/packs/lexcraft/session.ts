import {
  isBlockedCell,
  lexcraftPack,
  sessionFromGame,
  toGameState,
  type GameState,
  type Letter,
  type LexcraftMove,
  type MoveEvent,
  type Placement,
} from '@/core'

/**
 * Local play session: the engine `GameState` plus everything the UI stages
 * around it (selected rack letters, pending board tiles, messages). Pure and
 * reducer-shaped; rules stay in `@/core`, this only drives the Lexcraft
 * `RulePack` (`lexcraftPack.applyMove`).
 */

/** A rack letter staged on the board this turn (not yet committed). */
export interface PendingTile {
  readonly x: number
  readonly y: number
  readonly letter: Letter
  /** Rack slot it came from; `null` when it reuses the same letter already on the board. */
  readonly rackIndex: number | null
}

export interface Draft {
  /** Selected rack slots not yet placed, in selection order. */
  readonly selected: readonly number[]
  readonly pending: readonly PendingTile[]
}

export interface PlaySession {
  readonly game: GameState
  readonly draft: Draft
  /** Display order of the current rack (slot indexes); shuffling only changes this. */
  readonly rackOrder: readonly number[]
  /** Summary of the last committed move, e.g. "Ann played CAT for 6". */
  readonly lastMove: string | null
  /** Plain-language reason the last action failed; cleared by the next action. */
  readonly error: string | null
  /** True while the "pass the device" screen hides the next player's rack. */
  readonly handoff: boolean
}

export type PlayAction =
  | { readonly type: 'toggle-tile'; readonly rackIndex: number }
  | { readonly type: 'tap-cell'; readonly x: number; readonly y: number }
  | { readonly type: 'recall' }
  | { readonly type: 'shuffle'; readonly order: readonly number[] }
  | { readonly type: 'play' }
  | { readonly type: 'exchange' }
  | { readonly type: 'pass' }
  | { readonly type: 'continue' }

export const EMPTY_DRAFT: Draft = { selected: [], pending: [] }

export function currentRack(game: GameState): readonly Letter[] {
  return game.racks[game.currentPlayerIndex] ?? []
}

function identityOrder(length: number): number[] {
  return Array.from({ length }, (_, index) => index)
}

export function createSession(game: GameState): PlaySession {
  return {
    game,
    draft: EMPTY_DRAFT,
    rackOrder: identityOrder(currentRack(game).length),
    lastMove: null,
    error: null,
    handoff: false,
  }
}

/** Fisher–Yates permutation of `0..length-1`, for the UI-only rack shuffle. */
export function shuffledOrder(length: number, random: () => number = Math.random): number[] {
  const order = identityOrder(length)
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const a = order[i] as number
    order[i] = order[j] as number
    order[j] = a
  }
  return order
}

/** Placements to hand to `placeMove`. */
export function toPlacements(draft: Draft): Placement[] {
  return draft.pending.map(({ x, y, letter }) => ({ x, y, letter }))
}

export interface RackTile {
  readonly rackIndex: number
  readonly letter: Letter
  readonly state: 'free' | 'selected' | 'placed'
  /** 1-based position in the selection queue when selected. */
  readonly order: number | null
}

/** The current rack in display order with each slot's staging state. */
export function rackTiles(session: PlaySession): RackTile[] {
  const rack = currentRack(session.game)
  const placed = new Set(session.draft.pending.map((tile) => tile.rackIndex))
  return session.rackOrder.flatMap((rackIndex) => {
    const letter = rack[rackIndex]
    if (letter === undefined) return []
    const queue = session.draft.selected.indexOf(rackIndex)
    const state = placed.has(rackIndex) ? 'placed' : queue >= 0 ? 'selected' : 'free'
    return [{ rackIndex, letter, state, order: queue >= 0 ? queue + 1 : null } satisfies RackTile]
  })
}

const fail = (session: PlaySession, error: string): PlaySession => ({ ...session, error })

/** Starts the next turn from a state returned by a successful action. */
function advance(session: PlaySession, game: GameState, lastMove: string): PlaySession {
  return {
    game,
    draft: EMPTY_DRAFT,
    rackOrder: identityOrder(currentRack(game).length),
    lastMove,
    error: null,
    handoff: game.status === 'in-progress' && game.players.length > 1,
  }
}

function tapCell(session: PlaySession, x: number, y: number): PlaySession {
  const { game, draft } = session
  const base: PlaySession = { ...session, error: null }
  const at = draft.pending.find((tile) => tile.x === x && tile.y === y)
  if (at) {
    return { ...base, draft: { ...draft, pending: draft.pending.filter((tile) => tile !== at) } }
  }

  const slot = draft.selected[0]
  if (slot === undefined) return fail(session, 'Select a letter from your rack first.')
  const letter = currentRack(game)[slot]
  if (letter === undefined) return base

  const index = y * game.board.width + x
  if (isBlockedCell(game.env.cellTypes.get(game.board.cells[index] ?? 'plain'))) {
    return fail(session, 'That cell is blocked.')
  }
  const committed = game.letters[index] ?? null
  if (committed !== null) {
    if (committed !== letter.normalize('NFC').toUpperCase()) {
      return fail(session, `That cell already holds ${committed}.`)
    }
    // Same letter already there: reused, the rack letter stays selected.
    return { ...base, draft: { ...draft, pending: [...draft.pending, { x, y, letter: committed, rackIndex: null }] } }
  }
  return {
    ...base,
    draft: {
      selected: draft.selected.slice(1),
      pending: [...draft.pending, { x, y, letter, rackIndex: slot }],
    },
  }
}

/** Plain-language summary of a move's events, e.g. "Ann played CAT for 6 points." */
export function lexcraftMessages(
  events: readonly MoveEvent[],
  players: readonly { readonly name: string }[],
): string {
  const name = (index: number) => players[index]?.name ?? 'Player'
  const parts: string[] = []
  for (const event of events) {
    if (event.type === 'scored') {
      const words = event.words.map((word) => word.text).join(', ')
      const points = event.total === 1 ? '1 point' : `${event.total} points`
      parts.push(`${name(event.player)} played ${words} for ${points}.`)
    } else if (event.type === 'exchanged') {
      const count = event.count === 1 ? '1 letter' : `${event.count} letters`
      parts.push(`${name(event.player)} exchanged ${count}.`)
    } else if (event.type === 'passed') {
      parts.push(`${name(event.player)} passed.`)
    }
  }
  return parts.join(' ')
}

/** Runs one move through the pack; the new session, or the pack's plain-language error. */
function applyThroughPack(session: PlaySession, move: LexcraftMove): PlaySession {
  const { game } = session
  const result = lexcraftPack.applyMove(sessionFromGame(game), move)
  if (!result.ok) return fail(session, result.error.message)
  return advance(session, toGameState(result.state), lexcraftMessages(result.events, game.players))
}

export function sessionReducer(session: PlaySession, action: PlayAction): PlaySession {
  const { game, draft } = session
  if (action.type === 'continue') return { ...session, handoff: false }
  if (session.handoff || game.status !== 'in-progress') return session

  switch (action.type) {
    case 'toggle-tile': {
      if (draft.pending.some((tile) => tile.rackIndex === action.rackIndex)) return session
      const selected = draft.selected.includes(action.rackIndex)
        ? draft.selected.filter((slot) => slot !== action.rackIndex)
        : [...draft.selected, action.rackIndex]
      return { ...session, error: null, draft: { ...draft, selected } }
    }
    case 'tap-cell':
      return tapCell(session, action.x, action.y)
    case 'recall':
      return { ...session, error: null, draft: EMPTY_DRAFT }
    case 'shuffle':
      return { ...session, rackOrder: action.order }
    case 'play': {
      if (draft.pending.length === 0) return fail(session, 'Place at least one letter on the board first.')
      return applyThroughPack(session, { kind: 'place', placements: toPlacements(draft) })
    }
    case 'exchange': {
      if (draft.pending.length > 0) return fail(session, 'Recall the letters on the board before exchanging.')
      const rack = currentRack(game)
      const letters = draft.selected.flatMap((slot) => (rack[slot] === undefined ? [] : [rack[slot]]))
      if (letters.length === 0) return fail(session, 'Select the rack letters you want to exchange.')
      return applyThroughPack(session, { kind: 'exchange', letters })
    }
    case 'pass':
      return applyThroughPack(session, { kind: 'pass' })
  }
}
