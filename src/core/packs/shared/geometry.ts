import { cellIndex, type Board } from '../../board'
import { isBlockedCell, isStartCell, type CellTypeDefinition, type CellTypeRegistry } from '../../cells'
import type { Letter } from '../../tiles'

/** A letter to place at a cell. */
export interface Placement {
  readonly x: number
  readonly y: number
  readonly letter: Letter
}

/** One cell of a word formed by a play, handed to the pack's scorer. */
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

/** The pack's word scoring: the only part of placement analysis that differs between packs. */
export type WordScorer = (cells: readonly WordCell[]) => number

export type GeometryErrorCode =
  | 'no-tiles'
  | 'out-of-bounds'
  | 'duplicate-cell'
  | 'blocked-cell'
  | 'occupied-cell'
  | 'not-in-line'
  | 'gap'
  | 'no-word'
  | 'must-cover-start'
  | 'not-connected'

export interface GeometryError {
  readonly code: GeometryErrorCode
  readonly message: string
}

export interface GeometryInput {
  readonly board: Board
  /** Row-major letters already on the board (`null` = empty), same indexing as `board.cells`. */
  readonly letters: readonly (Letter | null)[]
  readonly cellTypes: CellTypeRegistry
  readonly placements: readonly Placement[]
  readonly scoreWord: WordScorer
}

export interface GeometryAnalysis {
  /** Tiles that actually leave the rack (placements on identical existing letters are dropped). */
  readonly newTiles: readonly Placement[]
  readonly words: readonly ScoredWord[]
  /** Letters of the board after the play. */
  readonly letters: readonly (Letter | null)[]
}

export type GeometryResult =
  | { readonly ok: true; readonly analysis: GeometryAnalysis }
  | { readonly ok: false; readonly error: GeometryError }

/**
 * Placement geometry shared by every rack-and-board pack (DESIGN.md rules):
 * bounds, blocked and occupied cells, one straight line, no gaps, every run of
 * 2+ letters through a new tile is a word (scored by the injected `scoreWord`),
 * the first play covers a start cell and later plays touch a letter. Racks and
 * dictionaries are the pack's business and are checked after this. Pure.
 */
export function analyzeGeometry(input: GeometryInput): GeometryResult {
  const fail = (code: GeometryErrorCode, message: string) =>
    ({ ok: false, error: { code, message } }) as const
  const { board, cellTypes, placements, scoreWord } = input
  const { width, height } = board

  if (placements.length === 0) return fail('no-tiles', 'Place at least one letter')

  const seen = new Set<number>()
  const newTiles: Placement[] = []
  for (const placement of placements) {
    const { x, y } = placement
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) {
      return fail('out-of-bounds', `Cell (${x}, ${y}) is outside the board`)
    }
    const index = cellIndex(board, x, y)
    if (seen.has(index)) return fail('duplicate-cell', `Cell (${x}, ${y}) is used twice`)
    seen.add(index)
    if (isBlockedCell(cellTypes.get(board.cells[index] as string))) {
      return fail('blocked-cell', `Cell (${x}, ${y}) is blocked`)
    }
    const letter = placement.letter.normalize('NFC').toUpperCase()
    const existing = input.letters[index] ?? null
    if (existing !== null) {
      if (existing !== letter) return fail('occupied-cell', `Cell (${x}, ${y}) already holds ${existing}`)
      continue // same letter already there: reused, no tile spent
    }
    newTiles.push({ x, y, letter })
  }
  if (newTiles.length === 0) return fail('no-tiles', 'Place at least one new letter')

  const first = newTiles[0] as Placement
  const sameRow = newTiles.every((tile) => tile.y === first.y)
  const sameCol = newTiles.every((tile) => tile.x === first.x)
  if (!sameRow && !sameCol) return fail('not-in-line', 'Letters must be in one row or one column')

  // Board after the play.
  const letters = input.letters.slice()
  for (const tile of newTiles) letters[cellIndex(board, tile.x, tile.y)] = tile.letter
  const at = (x: number, y: number): Letter | null =>
    x < 0 || y < 0 || x >= width || y >= height ? null : (letters[y * width + x] ?? null)

  // Contiguity: no empty cell between the first and last new tile.
  if (newTiles.length > 1) {
    const xs = newTiles.map((tile) => tile.x)
    const ys = newTiles.map((tile) => tile.y)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
        if (at(x, y) === null) return fail('gap', 'Letters must form one unbroken line')
      }
    }
  }

  const words = findFormedWords({ board, cellTypes, newTiles, at, scoreWord })
  if (words.length === 0) return fail('no-word', 'Letters must form a word of at least 2 letters')

  const boardWasEmpty = input.letters.every((letter) => letter === null)
  if (boardWasEmpty) {
    const coversStart = newTiles.some((tile) =>
      isStartCell(cellTypes.get(board.cells[tile.y * width + tile.x] as string)),
    )
    if (!coversStart) return fail('must-cover-start', 'The first play must cover a start cell')
  } else {
    const touches = newTiles.some((tile) =>
      ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => {
        const nx = tile.x + dx
        const ny = tile.y + dy
        return nx >= 0 && ny >= 0 && nx < width && ny < height && input.letters[ny * width + nx] != null
      }),
    )
    if (!touches) return fail('not-connected', 'The play must touch a letter already on the board')
  }

  return { ok: true, analysis: { newTiles, words, letters } }
}

/**
 * Every run of 2+ letters through a new tile is a newly formed word, once
 * (a word shared by several new tiles is not counted twice).
 */
export function findFormedWords(input: {
  readonly board: Board
  readonly cellTypes: CellTypeRegistry
  readonly newTiles: readonly Placement[]
  /** Letter at a cell of the board after the play; `null` outside the board or when empty. */
  readonly at: (x: number, y: number) => Letter | null
  readonly scoreWord: WordScorer
}): ScoredWord[] {
  const { board, cellTypes, newTiles, at, scoreWord } = input
  const { width } = board
  const isNew = new Set(newTiles.map((tile) => tile.y * width + tile.x))
  const wordsByKey = new Map<string, ScoredWord>()
  for (const tile of newTiles) {
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      let sx = tile.x
      let sy = tile.y
      while (at(sx - dx, sy - dy) !== null) {
        sx -= dx
        sy -= dy
      }
      const cells: WordCell[] = []
      for (let x = sx, y = sy; at(x, y) !== null; x += dx, y += dy) {
        cells.push({
          x,
          y,
          letter: at(x, y) as Letter,
          isNew: isNew.has(y * width + x),
          cellType: cellTypes.get(board.cells[y * width + x] as string),
        })
      }
      if (cells.length < 2) continue
      const key = `${sx},${sy},${dx}`
      if (!wordsByKey.has(key)) {
        wordsByKey.set(key, {
          text: cells.map((cell) => cell.letter).join(''),
          cells,
          score: scoreWord(cells),
        })
      }
    }
  }
  return [...wordsByKey.values()]
}
