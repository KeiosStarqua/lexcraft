import { cellIndex } from '../board'
import { isBlockedCell, isStartCell } from '../cells'
import type { Letter } from '../tiles'
import { removeLetters } from '../tiles'
import { scoreWord, type ScoredWord, type WordCell } from './score'
import type { GameState } from './state'

export interface Placement {
  readonly x: number
  readonly y: number
  readonly letter: Letter
}

export type ActionErrorCode =
  | 'game-over'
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
  | 'letter-not-in-rack'
  | 'invalid-word'
  | 'bag-too-small'

export interface ActionError {
  readonly code: ActionErrorCode
  readonly message: string
  /** Rejected words, for `invalid-word`. */
  readonly words?: readonly string[]
}

export function actionError(code: ActionErrorCode, message: string, words?: string[]): ActionError {
  return words ? { code, message, words } : { code, message }
}

export interface PlayAnalysis {
  /** Tiles that actually leave the rack (placements on identical existing letters are dropped). */
  readonly newTiles: readonly Placement[]
  readonly words: readonly ScoredWord[]
  readonly score: number
  /** Letters of the board after the play. */
  readonly letters: readonly (Letter | null)[]
  /** Rack of the current player after removing the played tiles (before refill). */
  readonly rack: readonly Letter[]
}

/** Validates a placement against DESIGN.md rules and scores it. Pure. */
export function analyzePlacement(
  state: GameState,
  placements: readonly Placement[],
): { ok: true; analysis: PlayAnalysis } | { ok: false; error: ActionError } {
  const fail = (code: ActionErrorCode, message: string, words?: string[]) =>
    ({ ok: false, error: actionError(code, message, words) }) as const
  const { board, env } = state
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
    if (isBlockedCell(env.cellTypes.get(board.cells[index] as string))) {
      return fail('blocked-cell', `Cell (${x}, ${y}) is blocked`)
    }
    const letter = placement.letter.normalize('NFC').toUpperCase()
    const existing = state.letters[index] ?? null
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
  const letters = state.letters.slice()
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

  // Every run of 2+ letters through a new tile is a newly formed word.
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
          cellType: env.cellTypes.get(board.cells[y * width + x] as string),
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
  const words = [...wordsByKey.values()]
  if (words.length === 0) return fail('no-word', 'Letters must form a word of at least 2 letters')

  const boardWasEmpty = state.letters.every((letter) => letter === null)
  if (boardWasEmpty) {
    const coversStart = newTiles.some((tile) =>
      isStartCell(env.cellTypes.get(board.cells[tile.y * width + tile.x] as string)),
    )
    if (!coversStart) return fail('must-cover-start', 'The first play must cover a start cell')
  } else {
    const touches = newTiles.some((tile) =>
      ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => {
        const nx = tile.x + dx
        const ny = tile.y + dy
        return nx >= 0 && ny >= 0 && nx < width && ny < height && state.letters[ny * width + nx] != null
      }),
    )
    if (!touches) return fail('not-connected', 'The play must touch a letter already on the board')
  }

  const rack = removeLetters(
    state.racks[state.currentPlayerIndex] ?? [],
    newTiles.map((tile) => tile.letter),
  )
  if (!rack) return fail('letter-not-in-rack', 'You do not have those letters')

  const invalid = words.filter((word) => !env.dictionary.has(word.text)).map((word) => word.text)
  if (invalid.length > 0) {
    return fail('invalid-word', `Not in the dictionary: ${invalid.join(', ')}`, invalid)
  }

  return {
    ok: true,
    analysis: {
      newTiles,
      words,
      score: words.reduce((sum, word) => sum + word.score, 0),
      letters,
      rack,
    },
  }
}
