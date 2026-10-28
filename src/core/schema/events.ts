import type { Tile } from './tile'

/** What a pack can ask the UI to offer. Closed set; extend it here (Unit A owns the union). */
export type MoveKind = 'place' | 'exchange' | 'pass' | 'set-letter' | 'check' | 'reveal'

/**
 * Small closed set of facts a move produced, used by UI messages and
 * animation. Packs may not invent events without extending this union.
 */
export type MoveEvent =
  | { readonly type: 'placed'; readonly tiles: readonly { readonly x: number; readonly y: number; readonly tile: Tile }[] }
  | { readonly type: 'scored'; readonly player: number; readonly words: readonly { readonly text: string; readonly score: number }[]; readonly total: number }
  | { readonly type: 'exchanged'; readonly player: number; readonly count: number }
  | { readonly type: 'passed'; readonly player: number }
  | { readonly type: 'letter-set'; readonly x: number; readonly y: number; readonly letter: string | null }
  | { readonly type: 'checked'; readonly scope: 'cell' | 'entry' | 'grid'; readonly wrong: number }
  | { readonly type: 'finished'; readonly winners: readonly number[] }

export interface ScoreBreakdown {
  readonly total: number
  readonly words: readonly { readonly text: string; readonly score: number }[]
  /** Extra points that are not part of a word (none in Lexcraft). */
  readonly bonuses: readonly { readonly label: string; readonly points: number }[]
}

export interface MoveError {
  readonly code: string
  readonly message: string
  /** Rejected words, for dictionary failures. */
  readonly words?: readonly string[]
}
