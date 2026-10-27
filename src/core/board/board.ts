import { PLAIN_CELL_ID, type CellTypeId } from '../cells'

/** DESIGN.md (Locked): default board is 15×15. Min/max limits are Open. */
export const DEFAULT_BOARD_WIDTH = 15
export const DEFAULT_BOARD_HEIGHT = 15

export interface Board {
  readonly width: number
  readonly height: number
  /** Row-major cell type ids, length `width * height`. */
  readonly cells: readonly CellTypeId[]
}

export function createBoard(
  width = DEFAULT_BOARD_WIDTH,
  height = DEFAULT_BOARD_HEIGHT,
  fill: CellTypeId = PLAIN_CELL_ID,
): Board {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`Board size must be positive integers, got ${width}×${height}`)
  }
  return { width, height, cells: Array.from({ length: width * height }, () => fill) }
}

export function cellIndex(board: Board, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= board.width || y >= board.height) {
    throw new RangeError(`Cell (${x}, ${y}) is outside the ${board.width}×${board.height} board`)
  }
  return y * board.width + x
}

export function getCell(board: Board, x: number, y: number): CellTypeId {
  return board.cells[cellIndex(board, x, y)] ?? PLAIN_CELL_ID
}

/** Returns a new board with one cell replaced (boards are immutable). */
export function setCell(board: Board, x: number, y: number, type: CellTypeId): Board {
  const cells = board.cells.slice()
  cells[cellIndex(board, x, y)] = type
  return { ...board, cells }
}
