import { createBoard, createDefaultBoard, type Board } from '../../board'
import {
  LETTER_2_CELL_ID,
  LETTER_3_CELL_ID,
  START_CELL_ID,
  WORD_2_CELL_ID,
  WORD_3_CELL_ID,
  type CellTypeId,
} from '../../cells'

/** The premium layout of this pack (a `boardPresets` entry). */
export const PREMIUM_15_ID = 'premium-15'
export const PREMIUM_15_SIZE = 15

/**
 * One octant of the layout as (x, y) with both in 0..7; every cell is
 * mirrored across both axes and the diagonal. Original design for this pack,
 * not a copy of any commercial board.
 */
const OCTANT: readonly (readonly [number, number, CellTypeId])[] = [
  [0, 0, WORD_3_CELL_ID], [0, 4, WORD_3_CELL_ID],
  [1, 7, WORD_2_CELL_ID], [2, 6, WORD_2_CELL_ID], [5, 5, WORD_2_CELL_ID],
  [1, 4, LETTER_3_CELL_ID], [4, 2, LETTER_3_CELL_ID],
  [0, 7, LETTER_2_CELL_ID], [3, 0, LETTER_2_CELL_ID], [3, 4, LETTER_2_CELL_ID], [6, 7, LETTER_2_CELL_ID],
]

/** The 15×15 premium board: start in the centre, symmetric premium cells. */
export function createPremium15Board(): Board {
  const size = PREMIUM_15_SIZE
  const last = size - 1
  const cells: CellTypeId[] = createBoard(size, size).cells.slice()
  for (const [x, y, type] of OCTANT) {
    for (const [px, py] of [[x, y], [y, x]] as const) {
      for (const cx of [px, last - px]) {
        for (const cy of [py, last - py]) cells[cy * size + cx] = type
      }
    }
  }
  cells[Math.floor(size / 2) * size + Math.floor(size / 2)] = START_CELL_ID
  return { width: size, height: size, cells }
}

/** The preset board of `id`, or `undefined` for an unknown id. */
export function presetBoard(id: string): Board | undefined {
  return id === PREMIUM_15_ID ? createPremium15Board() : undefined
}

/**
 * `/play?mode=scrabble-like` with no custom board arrives as the plain default
 * board (all plain, one centre start). Premiums are the point of this mode, so
 * that board is swapped for the premium preset; a board with any other cell
 * (an editor board, a hand-made one) is played as given.
 */
export function withModeBoard(board: Board): Board {
  if (board.width !== PREMIUM_15_SIZE || board.height !== PREMIUM_15_SIZE) return board
  const plain = createDefaultBoard(board.width, board.height)
  const isPlainDefault = plain.cells.every((id, index) => board.cells[index] === id)
  return isPlainDefault ? createPremium15Board() : board
}
