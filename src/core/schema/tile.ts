import type { Letter } from '../tiles'

/**
 * A letter on the board or in a rack, in the shared schema. Only the
 * Scrabble-like pack sets `blank` and `value`; the Lexcraft pack keeps its rule
 * that letters carry no point values.
 */
export interface Tile {
  /** Face letter; for a blank, the letter it was assigned. */
  readonly letter: Letter
  readonly blank?: boolean
  /** Per-letter points. Lexcraft and Crossword leave it undefined. */
  readonly value?: number
}
