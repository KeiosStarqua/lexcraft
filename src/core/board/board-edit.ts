import {
  createDefaultCellTypeRegistry,
  isStartCell,
  PLAIN_CELL_ID,
  START_CELL_ID,
  type CellTypeRegistry,
} from '../cells'
import { createBoard, createDefaultBoard, setCell, type Board } from './board'

/** Number of cells whose type has the `start` effect. */
export function countStartCells(
  board: Board,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): number {
  return board.cells.filter((id) => isStartCell(registry.get(id))).length
}

/** DESIGN.md (Locked): a playable board has at least one start cell. */
export function hasStartCell(
  board: Board,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): boolean {
  return countStartCells(board, registry) > 0
}

/** Returns the board unchanged when it has a start cell, else with the centre cell set to `start`. */
export function ensureStartCell(
  board: Board,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): Board {
  if (hasStartCell(board, registry)) return board
  return setCell(board, Math.floor(board.width / 2), Math.floor(board.height / 2), START_CELL_ID)
}

/**
 * Resizes a board keeping every cell that still fits at the same (x, y); the
 * top-left corner stays fixed, so growing adds plain cells on the right and
 * bottom and shrinking crops them. If the old board had a start cell and none
 * survives the crop, the new centre becomes `start`, so a playable board stays
 * playable. A board that had no start cell is left without one.
 * Throws `RangeError` for sizes outside 5–25.
 */
export function resizeBoard(
  board: Board,
  width: number,
  height: number,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): Board {
  const next = createBoard(width, height, PLAIN_CELL_ID)
  const cells = next.cells.slice()
  const copyWidth = Math.min(board.width, width)
  const copyHeight = Math.min(board.height, height)
  for (let y = 0; y < copyHeight; y += 1) {
    for (let x = 0; x < copyWidth; x += 1) {
      cells[y * width + x] = board.cells[y * board.width + x] ?? PLAIN_CELL_ID
    }
  }
  const resized: Board = { width, height, cells }
  return hasStartCell(board, registry) ? ensureStartCell(resized, registry) : resized
}

/** All plain except the centre start, at the board's current size. */
export function clearBoard(board: Board): Board {
  return createDefaultBoard(board.width, board.height)
}
