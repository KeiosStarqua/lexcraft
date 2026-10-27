import type { Board, CellTypeRegistry } from '@/core'

/**
 * Renderer-facing description of a board: just sizes and colours. It keeps the
 * Phaser code free of rules and cell-type logic.
 */
export interface BoardView {
  readonly width: number
  readonly height: number
  /** Row-major fill colours as 0xRRGGBB numbers. */
  readonly fills: readonly number[]
}

export function toBoardView(board: Board, registry: CellTypeRegistry): BoardView {
  return {
    width: board.width,
    height: board.height,
    fills: board.cells.map((id) => Number.parseInt(registry.get(id).color.replace('#', ''), 16)),
  }
}
