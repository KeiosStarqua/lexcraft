import type { CellTypeDefinition } from '../cells'
import { letterFactor, wordFactor } from '../cells'

export interface WordCell {
  readonly x: number
  readonly y: number
  readonly letter: string
  /** True when the tile was placed this turn. */
  readonly isNew: boolean
  readonly cellType: CellTypeDefinition
}

export interface ScoredWord {
  readonly text: string
  readonly cells: readonly WordCell[]
  readonly score: number
}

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
