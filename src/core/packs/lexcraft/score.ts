import { letterFactor, wordFactor } from '../../cells'
import type { WordCell } from '../shared'

export type { ScoredWord, WordCell } from '../shared'

/**
 * DESIGN.md (Locked) word score:
 *   letterTotal = word length + Σ (letterFactor − 1) over newly placed tiles
 *   score       = letterTotal × Π wordFactor over newly placed tiles
 * Existing board letters count 1 and never reapply their cell's multipliers.
 */
export function scoreWord(cells: readonly WordCell[]): number {
  let letterTotal = cells.length
  let multiplier = 1
  for (const cell of cells) {
    if (!cell.isNew) continue
    letterTotal += letterFactor(cell.cellType) - 1
    multiplier *= wordFactor(cell.cellType)
  }
  return letterTotal * multiplier
}
