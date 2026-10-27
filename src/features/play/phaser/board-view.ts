import {
  isStartCell,
  letterFactor,
  wordFactor,
  type Board,
  type CellTypeDefinition,
  type CellTypeRegistry,
} from '@/core'

/**
 * Renderer-facing description of a board: just sizes, colours and cell labels.
 * It keeps the Phaser code free of rules and cell-type logic.
 */
export interface BoardView {
  readonly width: number
  readonly height: number
  /** Row-major fill colours as 0xRRGGBB numbers. */
  readonly fills: readonly number[]
  /** Row-major short cell marks ("2L", "3W", "★"; empty for plain), so colour is not the only cue. */
  readonly labels: readonly string[]
}

/** A tile staged this turn, drawn in a distinct style until it is committed. */
export interface PendingTileView {
  readonly x: number
  readonly y: number
  readonly letter: string
}

/** The changing part of the board: committed letters plus this turn's staged tiles. */
export interface BoardTiles {
  /** Row-major committed letters (`null` = empty), same indexing as the view. */
  readonly letters: readonly (string | null)[]
  readonly pending: readonly PendingTileView[]
}

export function cellLabel(type: CellTypeDefinition): string {
  const parts: string[] = []
  if (isStartCell(type)) parts.push('★')
  const letter = letterFactor(type)
  if (letter > 1) parts.push(`${letter}L`)
  const word = wordFactor(type)
  if (word > 1) parts.push(`${word}W`)
  return parts.join(' ')
}

export function toBoardView(board: Board, registry: CellTypeRegistry): BoardView {
  return {
    width: board.width,
    height: board.height,
    fills: board.cells.map((id) => Number.parseInt(registry.get(id).color.replace('#', ''), 16)),
    labels: board.cells.map((id) => cellLabel(registry.get(id))),
  }
}
