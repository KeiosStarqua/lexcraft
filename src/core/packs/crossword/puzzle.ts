import { isValidBoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE, type Board } from '../../board/board'
import { BLOCKED_CELL_ID, PLAIN_CELL_ID } from '../../cells'
import type { LanguageCode } from '../../dictionary'
import { errResult, okResult, type Result } from '../../schema/result'
import type { Letter } from '../../tiles'

/** Crossword puzzle v1 (plan section 5.2): the pack-owned payload of `SessionSetup.data`. */

export type CrosswordDirection = 'across' | 'down'

export interface CrosswordClues {
  readonly across: Readonly<Record<string, string>>
  readonly down: Readonly<Record<string, string>>
}

export interface CrosswordPuzzle {
  readonly title: string
  readonly language: LanguageCode
  readonly author?: string
  readonly width: number
  readonly height: number
  /** Row-major, one character per cell, `.` for a black cell. */
  readonly solution: string
  readonly clues: CrosswordClues
}

/** A numbered run of at least two white cells. */
export interface CrosswordSlot {
  readonly number: number
  readonly dir: CrosswordDirection
  /** First cell. */
  readonly x: number
  readonly y: number
  readonly length: number
  /** Row-major cell indexes, in reading order. */
  readonly cells: readonly number[]
}

export interface CrosswordGrid {
  readonly width: number
  readonly height: number
  /** Row-major entry numbers (`null` = the cell starts no entry). */
  readonly numbers: readonly (number | null)[]
  /** Every entry: across ones first, then down ones, each by number. */
  readonly slots: readonly CrosswordSlot[]
  /** Row-major index into `slots` of the across / down entry through a cell (`null` = none). */
  readonly acrossAt: readonly (number | null)[]
  readonly downAt: readonly (number | null)[]
}

export const BLACK_CHAR = '.'

const EN_ALPHABET: readonly string[] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
/** The 29 toneless Vietnamese letters, in alphabet order (same set as the vi tiles). */
const VI_ALPHABET: readonly string[] = [
  'A', 'Ă', 'Â', 'B', 'C', 'D', 'Đ', 'E', 'Ê', 'G', 'H', 'I', 'K', 'L', 'M',
  'N', 'O', 'Ô', 'Ơ', 'P', 'Q', 'R', 'S', 'T', 'U', 'Ư', 'V', 'X', 'Y',
]
const ALPHABETS: Readonly<Record<string, readonly string[]>> = { en: EN_ALPHABET, vi: VI_ALPHABET }

/** Letters a puzzle of `language` may use (also the on-screen keyboard); `undefined` for an unsupported language. */
export function crosswordAlphabet(language: LanguageCode): readonly Letter[] | undefined {
  return ALPHABETS[language]
}

/** One NFC uppercase character, the form letters take on the board. */
export function normalizeCrosswordLetter(letter: string): Letter {
  return letter.normalize('NFC').toUpperCase()
}

const chars = (text: string): string[] => Array.from(text)

/** Numbering and entries derived from the black cells (standard convention; nothing is stored). */
export function deriveCrosswordGrid(width: number, height: number, black: readonly boolean[]): CrosswordGrid {
  const total = width * height
  const numbers: (number | null)[] = Array.from({ length: total }, () => null)
  const across: CrosswordSlot[] = []
  const down: CrosswordSlot[] = []
  const white = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && black[y * width + x] !== true
  let next = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!white(x, y)) continue
      const startsAcross = !white(x - 1, y) && white(x + 1, y)
      const startsDown = !white(x, y - 1) && white(x, y + 1)
      if (!startsAcross && !startsDown) continue
      next += 1
      numbers[y * width + x] = next
      if (startsAcross) {
        const cells: number[] = []
        for (let cx = x; white(cx, y); cx += 1) cells.push(y * width + cx)
        across.push({ number: next, dir: 'across', x, y, length: cells.length, cells })
      }
      if (startsDown) {
        const cells: number[] = []
        for (let cy = y; white(x, cy); cy += 1) cells.push(cy * width + x)
        down.push({ number: next, dir: 'down', x, y, length: cells.length, cells })
      }
    }
  }
  const slots = [...across, ...down]
  const acrossAt: (number | null)[] = Array.from({ length: total }, () => null)
  const downAt: (number | null)[] = Array.from({ length: total }, () => null)
  slots.forEach((slot, index) => {
    for (const cell of slot.cells) (slot.dir === 'across' ? acrossAt : downAt)[cell] = index
  })
  return { width, height, numbers, slots, acrossAt, downAt }
}

export const slotKey = (slot: Pick<CrosswordSlot, 'number' | 'dir'>): string => `${slot.number} ${slot.dir}`

/** The clue text of a slot (`''` if the puzzle has none). */
export function clueOf(puzzle: CrosswordPuzzle, slot: Pick<CrosswordSlot, 'number' | 'dir'>): string {
  return puzzle.clues[slot.dir][String(slot.number)] ?? ''
}

/** The black-cell mask of a puzzle's solution. */
export function puzzleBlackMask(puzzle: Pick<CrosswordPuzzle, 'solution'>): boolean[] {
  return chars(puzzle.solution).map((char) => char === BLACK_CHAR)
}

/** Row-major solution letters of a valid puzzle (`null` on black cells). */
export function puzzleSolution(puzzle: Pick<CrosswordPuzzle, 'solution'>): (Letter | null)[] {
  return chars(puzzle.solution).map((char) => (char === BLACK_CHAR ? null : char))
}

/** The board a puzzle defines: `blocked` where the solution has `.`, `plain` elsewhere. */
export function crosswordPuzzleBoard(puzzle: Pick<CrosswordPuzzle, 'width' | 'height' | 'solution'>): Board {
  return {
    width: puzzle.width,
    height: puzzle.height,
    cells: chars(puzzle.solution).map((char) => (char === BLACK_CHAR ? BLOCKED_CELL_ID : PLAIN_CELL_ID)),
  }
}

/**
 * Every problem of a puzzle (empty = valid): size, solution length and
 * alphabet, cells that belong to no entry, missing and extra clues. Messages
 * name the cell or the clue so an author can fix the file.
 */
export function crosswordPuzzleProblems(puzzle: CrosswordPuzzle): string[] {
  const problems: string[] = []
  const alphabet = crosswordAlphabet(puzzle.language)
  if (alphabet === undefined) problems.push(`Puzzle language "${puzzle.language}" is not supported (use en or vi)`)
  if (!isValidBoardSize(puzzle.width, puzzle.height)) {
    problems.push(`Puzzle size must be ${MIN_BOARD_SIZE} to ${MAX_BOARD_SIZE} cells per side, got ${puzzle.width}×${puzzle.height}`)
    return problems
  }
  const cells = chars(puzzle.solution)
  const total = puzzle.width * puzzle.height
  if (cells.length !== total) {
    problems.push(`Solution has ${cells.length} characters but a ${puzzle.width}×${puzzle.height} puzzle needs ${total}`)
    return problems
  }
  const at = (index: number) => `row ${Math.floor(index / puzzle.width) + 1}, column ${(index % puzzle.width) + 1}`
  if (alphabet !== undefined) {
    cells.forEach((char, index) => {
      if (char !== BLACK_CHAR && !alphabet.includes(char)) {
        problems.push(`Solution letter "${char}" at ${at(index)} is not in the ${puzzle.language} alphabet`)
      }
    })
  }
  const black = cells.map((char) => char === BLACK_CHAR)
  const grid = deriveCrosswordGrid(puzzle.width, puzzle.height, black)
  if (grid.slots.length === 0) problems.push('The puzzle has no words (an entry needs at least 2 white cells in a row)')
  black.forEach((isBlack, index) => {
    if (!isBlack && grid.acrossAt[index] === null && grid.downAt[index] === null) {
      problems.push(`The white cell at ${at(index)} is not part of any word`)
    }
  })
  for (const slot of grid.slots) {
    const clue = puzzle.clues[slot.dir][String(slot.number)]
    if (clue === undefined || clue.trim() === '') problems.push(`Missing clue for ${slot.number} ${slot.dir}`)
  }
  for (const dir of ['across', 'down'] as const) {
    for (const key of Object.keys(puzzle.clues[dir])) {
      const exists = grid.slots.some((slot) => slot.dir === dir && String(slot.number) === key)
      if (!exists) problems.push(`Clue "${key} ${dir}" does not match any word in the grid`)
    }
  }
  return problems
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseClueSide(value: unknown, side: CrosswordDirection): Result<Record<string, string>> {
  if (value === undefined) return okResult({})
  if (!isRecord(value)) return errResult(`Clues "${side}" must be an object of number -> text`)
  const out: Record<string, string> = {}
  for (const [key, text] of Object.entries(value)) {
    if (typeof text !== 'string') return errResult(`Clue "${key} ${side}" must be text`)
    out[key] = text
  }
  return okResult(out)
}

/**
 * Parses Crossword puzzle v1 (a JSON string or value) and validates it fully.
 * `size` supplies the width and height when the file leaves them out (a Board
 * file v2 carries them); if both are given they must agree. Never throws.
 */
export function parseCrosswordPuzzle(
  input: unknown,
  size?: { readonly width: number; readonly height: number },
): Result<CrosswordPuzzle> {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input)
    } catch {
      return errResult('Puzzle is not valid JSON')
    }
  }
  if (!isRecord(value)) return errResult('Puzzle must be a JSON object')
  const { title, language, author, width, height, solution, clues } = value
  if (typeof title !== 'string' || title.trim() === '') return errResult('Puzzle needs a title')
  if (typeof language !== 'string') return errResult('Puzzle needs a language (en or vi)')
  if (author !== undefined && typeof author !== 'string') return errResult('Puzzle author must be text')
  if (typeof solution !== 'string') return errResult('Puzzle needs a solution string (one character per cell, "." for black)')
  if (!isRecord(clues)) return errResult('Puzzle needs clues with "across" and "down"')
  for (const key of ['width', 'height'] as const) {
    const given = value[key]
    if (given !== undefined && typeof given !== 'number') return errResult(`Puzzle ${key} must be a number`)
  }
  const w = typeof width === 'number' ? width : size?.width
  const h = typeof height === 'number' ? height : size?.height
  if (w === undefined || h === undefined) return errResult('Puzzle needs a width and a height')
  if (size !== undefined && (w !== size.width || h !== size.height)) {
    return errResult(`Puzzle is ${w}×${h} but the board is ${size.width}×${size.height}`)
  }
  const across = parseClueSide(clues.across, 'across')
  if (!across.ok) return across
  const down = parseClueSide(clues.down, 'down')
  if (!down.ok) return down
  const puzzle: CrosswordPuzzle = {
    title: title.trim(),
    language,
    ...(author === undefined ? {} : { author }),
    width: w,
    height: h,
    solution: solution.normalize('NFC').toUpperCase(),
    clues: { across: across.value, down: down.value },
  }
  const problems = crosswordPuzzleProblems(puzzle)
  if (problems.length > 0) return errResult(problems.join('; '))
  return okResult(puzzle)
}

/**
 * Checks a board against a puzzle: same size and `blocked` exactly where the
 * solution has `.` (plain elsewhere). Returns problems (empty = they match).
 */
export function crosswordBoardProblems(puzzle: CrosswordPuzzle, board: Board): string[] {
  if (board.width !== puzzle.width || board.height !== puzzle.height) {
    return [`Board is ${board.width}×${board.height} but the puzzle is ${puzzle.width}×${puzzle.height}`]
  }
  const problems: string[] = []
  const expected = crosswordPuzzleBoard(puzzle)
  board.cells.forEach((id, index) => {
    if (id !== expected.cells[index]) {
      const where = `row ${Math.floor(index / board.width) + 1}, column ${(index % board.width) + 1}`
      problems.push(
        expected.cells[index] === BLOCKED_CELL_ID
          ? `The solution has a black cell at ${where} but the board does not`
          : `The board has a black or special cell at ${where} where the solution has a letter`,
      )
    }
  })
  return problems
}
