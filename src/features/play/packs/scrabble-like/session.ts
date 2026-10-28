import {
  alphabetFor,
  isBlockedCell,
  scrabbleLikePack,
  tileFace,
  tileValue,
  type MoveEvent,
  type ScrabbleLikeMove,
  type ScrabbleLikeSession,
  type TilePlacement,
  type Tile,
} from '@/core'

/**
 * Word Rack (pack id `scrabble-like`) play session: the pack's session plus
 * everything the UI stages around it. Pure and reducer-shaped; rules stay in
 * `@/core`, this only drives `scrabbleLikePack.applyMove`.
 */

/** A rack tile staged on the board this turn (not yet committed). */
export interface PendingTile {
  readonly x: number
  readonly y: number
  /** Face letter on the board; for a blank, the letter chosen for it. */
  readonly letter: string
  readonly blank: boolean
  /** Points shown on the tile (0 for a blank). */
  readonly value: number
  /** Rack slot it came from. */
  readonly rackIndex: number
}

export interface Draft {
  /** Selected rack slots not yet placed, in selection order. */
  readonly selected: readonly number[]
  readonly pending: readonly PendingTile[]
}

/** A blank was tapped onto a cell and waits for the letter it stands for. */
export interface BlankPrompt {
  readonly x: number
  readonly y: number
  readonly rackIndex: number
}

export interface WordRackSession {
  readonly game: ScrabbleLikeSession
  readonly draft: Draft
  /** Display order of the current rack (slot indexes); shuffling only changes this. */
  readonly rackOrder: readonly number[]
  readonly blankPrompt: BlankPrompt | null
  /** Summary of the last committed move, e.g. "Ann played CAT for 6 points." */
  readonly lastMove: string | null
  /** "Full rack bonus" text after a play that earned it; cleared by the next action. */
  readonly toast: string | null
  /** Plain-language reason the last action failed; cleared by the next action. */
  readonly error: string | null
  /** True while the "pass the device" screen hides the next player's rack. */
  readonly handoff: boolean
}

export type WordRackAction =
  | { readonly type: 'toggle-tile'; readonly rackIndex: number }
  | { readonly type: 'tap-cell'; readonly x: number; readonly y: number }
  | { readonly type: 'assign-blank'; readonly letter: string }
  | { readonly type: 'cancel-blank' }
  | { readonly type: 'recall' }
  | { readonly type: 'shuffle'; readonly order: readonly number[] }
  | { readonly type: 'play' }
  | { readonly type: 'exchange' }
  | { readonly type: 'pass' }
  | { readonly type: 'continue' }

export const EMPTY_DRAFT: Draft = { selected: [], pending: [] }

export function currentRack(game: ScrabbleLikeSession): readonly Tile[] {
  return game.pack.racks[game.currentPlayerIndex] ?? []
}

const identityOrder = (length: number): number[] => Array.from({ length }, (_, index) => index)

export function createSession(game: ScrabbleLikeSession): WordRackSession {
  return {
    game,
    draft: EMPTY_DRAFT,
    rackOrder: identityOrder(currentRack(game).length),
    blankPrompt: null,
    lastMove: null,
    toast: null,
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

export function toPlacements(draft: Draft): TilePlacement[] {
  return draft.pending.map(({ x, y, letter, blank }) => ({ x, y, letter, ...(blank ? { blank: true } : {}) }))
}

export interface RackTile {
  readonly rackIndex: number
  readonly letter: string
  readonly value: number
  readonly state: 'free' | 'selected' | 'placed'
  /** 1-based position in the selection queue when selected. */
  readonly order: number | null
}

/** The current rack in display order with each slot's staging state (a blank shows as "?"). */
export function rackTiles(session: WordRackSession): RackTile[] {
  const rack = currentRack(session.game)
  const placed = new Set(session.draft.pending.map((tile) => tile.rackIndex))
  return session.rackOrder.flatMap((rackIndex) => {
    const tile = rack[rackIndex]
    if (tile === undefined) return []
    const queue = session.draft.selected.indexOf(rackIndex)
    const state = placed.has(rackIndex) ? 'placed' : queue >= 0 ? 'selected' : 'free'
    return [
      { rackIndex, letter: tileFace(tile), value: tileValue(tile), state, order: queue >= 0 ? queue + 1 : null } satisfies RackTile,
    ]
  })
}

/** The move the staged tiles would make. */
export const draftMove = (draft: Draft): ScrabbleLikeMove => ({ kind: 'place', placements: toPlacements(draft) })

/** Points the staged tiles would earn (words and full-rack bonus), or `null` when they do not form a line yet. */
export function previewScore(session: WordRackSession) {
  if (session.draft.pending.length === 0 || session.game.status !== 'in-progress') return null
  return scrabbleLikePack.scoreMove(session.game, draftMove(session.draft))
}

const points = (n: number) => (n === 1 ? '1 point' : `${n} points`)

/** Plain-language summary of a move's events, e.g. "Ann played CAT for 6 points." */
export function wordRackMessages(
  events: readonly MoveEvent[],
  players: readonly { readonly name: string }[],
): string {
  const name = (index: number) => players[index]?.name ?? 'Player'
  const parts: string[] = []
  for (const event of events) {
    if (event.type === 'scored') {
      const words = event.words.map((word) => word.text).join(', ')
      const bonus = event.total - event.words.reduce((sum, word) => sum + word.score, 0)
      const extra = bonus > 0 ? ` including a ${bonus}-point full rack bonus` : ''
      parts.push(`${name(event.player)} played ${words} for ${points(event.total)}${extra}.`)
    } else if (event.type === 'exchanged') {
      const count = event.count === 1 ? '1 tile' : `${event.count} tiles`
      parts.push(`${name(event.player)} exchanged ${count}.`)
    } else if (event.type === 'passed') {
      parts.push(`${name(event.player)} passed.`)
    }
  }
  return parts.join(' ')
}

/** The full-rack bonus of a move's events, 0 when none. */
export function bonusOf(events: readonly MoveEvent[]): number {
  for (const event of events) {
    if (event.type === 'scored') return event.total - event.words.reduce((sum, word) => sum + word.score, 0)
  }
  return 0
}

const fail = (session: WordRackSession, error: string): WordRackSession => ({ ...session, error })

/** Starts the next turn from a state returned by a successful move. */
function advance(session: WordRackSession, game: ScrabbleLikeSession, lastMove: string, bonus: number): WordRackSession {
  return {
    game,
    draft: EMPTY_DRAFT,
    rackOrder: identityOrder(currentRack(game).length),
    blankPrompt: null,
    lastMove,
    toast: bonus > 0 ? `Full rack bonus! +${bonus}` : null,
    error: null,
    handoff: game.status === 'in-progress' && game.players.length > 1,
  }
}

function applyThroughPack(session: WordRackSession, move: ScrabbleLikeMove): WordRackSession {
  const { game } = session
  const result = scrabbleLikePack.applyMove(game, move)
  if (!result.ok) return fail(session, result.error.message)
  return advance(session, result.state, wordRackMessages(result.events, game.players), bonusOf(result.events))
}

function stage(session: WordRackSession, x: number, y: number, rackIndex: number, tile: PendingTile): WordRackSession {
  const { draft } = session
  return {
    ...session,
    error: null,
    toast: null,
    blankPrompt: null,
    draft: { selected: draft.selected.filter((slot) => slot !== rackIndex), pending: [...draft.pending, tile] },
  }
}

function tapCell(session: WordRackSession, x: number, y: number): WordRackSession {
  const { game, draft } = session
  const base: WordRackSession = { ...session, error: null, toast: null }
  const at = draft.pending.find((tile) => tile.x === x && tile.y === y)
  if (at) return { ...base, draft: { ...draft, pending: draft.pending.filter((tile) => tile !== at) } }

  const slot = draft.selected[0]
  if (slot === undefined) return fail(session, 'Select a tile from your rack first.')
  const tile = currentRack(game)[slot]
  if (tile === undefined) return base

  const { board } = game.setup
  const index = y * board.width + x
  if (isBlockedCell(game.pack.env.cellTypes.get(board.cells[index] ?? 'plain'))) return fail(session, 'That cell is blocked.')
  const committed = game.pack.letters[index] ?? null
  if (committed !== null) return fail(session, `That cell already holds ${committed.letter}.`)

  if (tile.blank === true) return { ...base, blankPrompt: { x, y, rackIndex: slot } }
  return stage(session, x, y, slot, { x, y, letter: tile.letter, blank: false, value: tileValue(tile), rackIndex: slot })
}

export function wordRackReducer(session: WordRackSession, action: WordRackAction): WordRackSession {
  const { game, draft } = session
  if (action.type === 'continue') return { ...session, handoff: false, toast: game.players.length > 1 ? null : session.toast }
  if (session.handoff || game.status !== 'in-progress') return session

  if (session.blankPrompt) {
    const prompt = session.blankPrompt
    if (action.type === 'cancel-blank') return { ...session, blankPrompt: null }
    if (action.type !== 'assign-blank') return session
    const alphabet = alphabetFor(game.setup.languages)
    if (!alphabet.includes(action.letter)) return fail(session, 'Pick one of the letters offered.')
    return stage(session, prompt.x, prompt.y, prompt.rackIndex, {
      x: prompt.x,
      y: prompt.y,
      letter: action.letter,
      blank: true,
      value: 0,
      rackIndex: prompt.rackIndex,
    })
  }

  switch (action.type) {
    case 'toggle-tile': {
      if (draft.pending.some((tile) => tile.rackIndex === action.rackIndex)) return session
      const selected = draft.selected.includes(action.rackIndex)
        ? draft.selected.filter((slot) => slot !== action.rackIndex)
        : [...draft.selected, action.rackIndex]
      return { ...session, error: null, toast: null, draft: { ...draft, selected } }
    }
    case 'tap-cell':
      return tapCell(session, action.x, action.y)
    case 'assign-blank':
    case 'cancel-blank':
      return session
    case 'recall':
      return { ...session, error: null, toast: null, draft: EMPTY_DRAFT }
    case 'shuffle':
      return { ...session, rackOrder: action.order }
    case 'play': {
      if (draft.pending.length === 0) return fail(session, 'Place at least one tile on the board first.')
      return applyThroughPack(session, draftMove(draft))
    }
    case 'exchange': {
      if (draft.pending.length > 0) return fail(session, 'Recall the tiles on the board before exchanging.')
      const rack = currentRack(game)
      const tiles = draft.selected.flatMap((slot) => {
        const tile = rack[slot]
        return tile === undefined ? [] : [tile.blank === true ? { letter: tile.letter, blank: true } : { letter: tile.letter }]
      })
      if (tiles.length === 0) return fail(session, 'Select the rack tiles you want to exchange.')
      return applyThroughPack(session, { kind: 'exchange', tiles })
    }
    case 'pass':
      return applyThroughPack(session, { kind: 'pass' })
  }
}
