import { cellIndex } from '../../board'
import { letterFactor, wordFactor } from '../../cells'
import type { MoveError } from '../../schema/events'
import type { Tile } from '../../schema/tile'
import { RACK_SIZE, type Letter } from '../../tiles'
import { analyzeGeometry, type Placement, type ScoredWord, type WordCell, type WordScorer } from '../shared'
import { BLANK_FACE } from './tables'
import type { ScrabbleLikeSession } from './types'

/** A letter to place; `blank` = it is a blank tile standing for `letter`. */
export interface TilePlacement extends Placement {
  readonly blank?: boolean
}

/** A rack tile named by its face (`blank` for the blank tile). */
export interface TileRef {
  readonly letter: Letter
  readonly blank?: boolean
}

export const error = (code: string, message: string, words?: readonly string[]): { ok: false; error: MoveError } => ({
  ok: false,
  error: words ? { code, message, words } : { code, message },
})

export const tileValue = (tile: Tile): number => (tile.blank ? 0 : (tile.value ?? 0))

export const rackValue = (rack: readonly Tile[]): number => rack.reduce((sum, tile) => sum + tileValue(tile), 0)

/** The face a player sees for a rack tile ("?" for a blank). */
export const tileFace = (tile: Tile): string => (tile.blank && tile.letter === BLANK_FACE ? '?' : tile.letter)

const matches = (tile: Tile, ref: TileRef): boolean =>
  ref.blank === true ? tile.blank === true : tile.blank !== true && tile.letter === ref.letter

/** Takes one tile per ref from the rack; `null` when the rack does not hold them all. */
export function takeFromRack(
  rack: readonly Tile[],
  refs: readonly TileRef[],
): { rest: Tile[]; taken: Tile[] } | null {
  const rest = rack.slice()
  const taken: Tile[] = []
  for (const ref of refs) {
    const index = rest.findIndex((tile) => matches(tile, ref))
    if (index < 0) return null
    taken.push(rest.splice(index, 1)[0] as Tile)
  }
  return { rest, taken }
}

export interface ScrabbleLikePlayAnalysis {
  /** Tiles that leave the rack, as they land on the board (face letter, value, blank flag). */
  readonly placed: readonly { readonly x: number; readonly y: number; readonly tile: Tile }[]
  readonly words: readonly ScoredWord[]
  readonly wordScore: number
  /** Full-rack bonus earned (0 when none or disabled). */
  readonly bonus: number
  readonly total: number
  readonly letters: readonly (Tile | null)[]
  /** The mover's rack without the played tiles (before refill). */
  readonly rest: readonly Tile[]
}

/**
 * Scrabble-like word score: Σ(tile value × letter factor of a new tile) ×
 * Π(word factor of new tiles). Existing tiles count face value only and never
 * reapply their cell; a blank is worth 0. `valueAt` returns the points of the
 * tile at a word cell.
 */
export function scoreWordWith(cells: readonly WordCell[], valueAt: (cell: WordCell) => number): number {
  let letterTotal = 0
  let multiplier = 1
  for (const cell of cells) {
    const points = valueAt(cell)
    if (cell.isNew) {
      letterTotal += points * letterFactor(cell.cellType)
      multiplier *= wordFactor(cell.cellType)
    } else {
      letterTotal += points
    }
  }
  return letterTotal * multiplier
}

/**
 * Validates a play and scores it (shared geometry, then rack, then
 * dictionary). `checkWords: false` skips the dictionary (the score preview).
 */
export function analyzePlay(
  s: ScrabbleLikeSession,
  placements: readonly TilePlacement[],
  checkWords: boolean,
): { ok: true; analysis: ScrabbleLikePlayAnalysis } | { ok: false; error: MoveError } {
  const { board } = s.setup
  const { env, config, letters: onBoard } = s.pack
  const rack = s.pack.racks[s.currentPlayerIndex] ?? []

  const blankAt = new Set<number>()
  for (const placement of placements) {
    const { x, y } = placement
    if (placement.blank === true && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < board.width && y < board.height) {
      blankAt.add(cellIndex(board, x, y))
    }
  }

  const rackValueOf = (letter: Letter): number =>
    tileValue(rack.find((tile) => tile.blank !== true && tile.letter === letter) ?? { letter, value: 0 })
  const valueAt = (cell: WordCell): number =>
    cell.isNew
      ? blankAt.has(cell.y * board.width + cell.x)
        ? 0
        : rackValueOf(cell.letter)
      : tileValue(onBoard[cell.y * board.width + cell.x] ?? { letter: cell.letter, value: 0 })
  const scoreWord: WordScorer = (cells) => scoreWordWith(cells, valueAt)

  const geometry = analyzeGeometry({
    board,
    letters: onBoard.map((tile) => tile?.letter ?? null),
    cellTypes: env.cellTypes,
    placements,
    scoreWord,
  })
  if (!geometry.ok) return error(geometry.error.code, geometry.error.message)
  const { newTiles, words } = geometry.analysis

  const refs: TileRef[] = newTiles.map((tile) =>
    blankAt.has(tile.y * board.width + tile.x) ? { letter: tile.letter, blank: true } : { letter: tile.letter },
  )
  const taken = takeFromRack(rack, refs)
  if (!taken) {
    return error(
      'letter-not-in-rack',
      refs.some((ref) => ref.blank) && !rack.some((tile) => tile.blank)
        ? 'You do not have a blank tile'
        : 'You do not have those letters',
    )
  }

  if (checkWords) {
    const invalid = words.filter((word) => !env.dictionary.has(word.text)).map((word) => word.text)
    if (invalid.length > 0) return error('invalid-word', `Not in the dictionary: ${invalid.join(', ')}`, invalid)
  }

  const placed = newTiles.map((tile, index) => {
    const ref = refs[index] as TileRef
    const source = taken.taken[index] as Tile
    const landed: Tile = ref.blank
      ? { letter: tile.letter, blank: true, value: 0 }
      : { letter: tile.letter, value: tileValue(source) }
    return { x: tile.x, y: tile.y, tile: landed }
  })
  const letters = onBoard.slice()
  for (const { x, y, tile } of placed) letters[cellIndex(board, x, y)] = tile

  const wordScore = words.reduce((sum, word) => sum + word.score, 0)
  const bonus = newTiles.length === RACK_SIZE ? config.fullRackBonus : 0
  return {
    ok: true,
    analysis: { placed, words, wordScore, bonus, total: wordScore + bonus, letters, rest: taken.rest },
  }
}
