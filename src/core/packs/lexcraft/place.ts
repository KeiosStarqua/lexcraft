import type { Letter } from '../../tiles'
import { removeLetters } from '../../tiles'
import { analyzeGeometry, type GeometryErrorCode, type Placement } from '../shared'
import { scoreWord, type ScoredWord } from './score'
import type { GameState } from './state'

export type { Placement } from '../shared'

export type ActionErrorCode =
  | GeometryErrorCode
  | 'game-over'
  | 'letter-not-in-rack'
  | 'invalid-word'
  | 'bag-too-small'

export interface ActionError {
  readonly code: ActionErrorCode
  readonly message: string
  /** Rejected words, for `invalid-word`. */
  readonly words?: readonly string[]
}

export function actionError(code: ActionErrorCode, message: string, words?: string[]): ActionError {
  return words ? { code, message, words } : { code, message }
}

export interface PlayAnalysis {
  /** Tiles that actually leave the rack (placements on identical existing letters are dropped). */
  readonly newTiles: readonly Placement[]
  readonly words: readonly ScoredWord[]
  readonly score: number
  /** Letters of the board after the play. */
  readonly letters: readonly (Letter | null)[]
  /** Rack of the current player after removing the played tiles (before refill). */
  readonly rack: readonly Letter[]
}

/**
 * Validates a placement against DESIGN.md rules and scores it. Pure. The
 * geometry is shared with the other packs; the rack and the dictionary are
 * checked here, in the same order as before.
 */
export function analyzePlacement(
  state: GameState,
  placements: readonly Placement[],
): { ok: true; analysis: PlayAnalysis } | { ok: false; error: ActionError } {
  const { board, env } = state
  const geometry = analyzeGeometry({
    board,
    letters: state.letters,
    cellTypes: env.cellTypes,
    placements,
    scoreWord,
  })
  if (!geometry.ok) return { ok: false, error: actionError(geometry.error.code, geometry.error.message) }
  const { newTiles, words, letters } = geometry.analysis

  const rack = removeLetters(
    state.racks[state.currentPlayerIndex] ?? [],
    newTiles.map((tile) => tile.letter),
  )
  if (!rack) return { ok: false, error: actionError('letter-not-in-rack', 'You do not have those letters') }

  const invalid = words.filter((word) => !env.dictionary.has(word.text)).map((word) => word.text)
  if (invalid.length > 0) {
    return { ok: false, error: actionError('invalid-word', `Not in the dictionary: ${invalid.join(', ')}`, invalid) }
  }

  return {
    ok: true,
    analysis: {
      newTiles,
      words,
      score: words.reduce((sum, word) => sum + word.score, 0),
      letters,
      rack,
    },
  }
}
