import { PLAIN_CELL_ID, START_CELL_ID, type CellTypeId } from '../cells'

/** DESIGN.md (Locked): default board is 15×15; size is 5×5 to 25×25. */
export const DEFAULT_BOARD_WIDTH = 15
export const DEFAULT_BOARD_HEIGHT = 15
export const MIN_BOARD_SIZE = 5
export const MAX_BOARD_SIZE = 25

export interface Board {
  readonly width: number
  readonly height: number
  /** Row-major cell type ids, length `width * height`. */
  readonly cells: readonly CellTypeId[]
}

export function isValidBoardSize(width: number, height: number): boolean {
  const ok = (n: number) => Number.isInteger(n) && n >= MIN_BOARD_SIZE && n <= MAX_BOARD_SIZE
  return ok(width) && ok(height)
}

export function createBoard(
  width = DEFAULT_BOARD_WIDTH,
  height = DEFAULT_BOARD_HEIGHT,
  fill: CellTypeId = PLAIN_CELL_ID,
): Board {
  if (!isValidBoardSize(width, height)) {
    throw new RangeError(
      `Board size must be integers from ${MIN_BOARD_SIZE} to ${MAX_BOARD_SIZE}, got ${width}×${height}`,
    )
  }
  return { width, height, cells: Array.from({ length: width * height }, () => fill) }
}

/** All plain except the centre cell, which is `start`. */
export function createDefaultBoard(
  width = DEFAULT_BOARD_WIDTH,
  height = DEFAULT_BOARD_HEIGHT,
): Board {
  const board = createBoard(width, height)
  return setCell(board, Math.floor(width / 2), Math.floor(height / 2), START_CELL_ID)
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
