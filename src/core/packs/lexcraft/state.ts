import { isValidBoardSize, type Board } from '../../board'
import {
  createDefaultCellTypeRegistry,
  isStartCell,
  type CellTypeRegistry,
} from '../../cells'
import type { Dictionary, LanguageCode } from '../../dictionary'
import {
  createBag,
  drawLetters,
  hasFrequencyTable,
  RACK_SIZE,
  type Letter,
  type Random,
} from '../../tiles'
import { validateGameSetup, type GameSetup } from './setup'

export interface PlayerState {
  readonly id: number
  readonly name: string
  readonly score: number
}

/** Injected collaborators; not game data, never changed after creation. */
export interface GameEnv {
  readonly dictionary: Dictionary
  readonly cellTypes: CellTypeRegistry
  readonly random: Random
}

export type GameStatus = 'in-progress' | 'finished'

export interface GameState {
  readonly board: Board
  /** Row-major letters placed on the board (`null` = empty), same indexing as `board.cells`. */
  readonly letters: readonly (Letter | null)[]
  /** Shared bag; letters are drawn from the end. */
  readonly bag: readonly Letter[]
  /** One rack per player, indexed like `players`. */
  readonly racks: readonly (readonly Letter[])[]
  readonly languages: readonly LanguageCode[]
  readonly players: readonly PlayerState[]
  readonly currentPlayerIndex: number
  readonly status: GameStatus
  /** Consecutive passes since the last place or exchange. */
  readonly passStreak: number
  /** Ids of the highest-scoring players; empty until the game is finished. */
  readonly winners: readonly number[]
  readonly env: GameEnv
}

export interface GameOptions {
  readonly dictionary: Dictionary
  /** Defaults to the built-in catalog. */
  readonly cellTypes?: CellTypeRegistry
  /** Defaults to `Math.random`. */
  readonly random?: Random
}

/** Returns human-readable problems with a setup; empty means playable. */
export function validateGameSetupFull(setup: GameSetup, cellTypes: CellTypeRegistry): string[] {
  const problems = validateGameSetup(setup)
  const { board } = setup
  if (!isValidBoardSize(board.width, board.height)) {
    problems.push('Board size is outside the allowed range')
  }
  if (board.cells.length !== board.width * board.height) {
    problems.push('Board cells do not match its size')
  }
  if (board.cells.some((id) => !cellTypes.has(id))) problems.push('Board uses unknown cell types')
  else if (!board.cells.some((id) => isStartCell(cellTypes.get(id)))) {
    problems.push('Board needs at least one start cell')
  }
  for (const language of setup.languages) {
    if (!hasFrequencyTable(language)) problems.push(`No letters available for "${language}"`)
  }
  return problems
}

/**
 * Starts a game: shuffles the bag and deals a rack of 7 to each player.
 * Throws when the setup is invalid.
 */
export function createGame(setup: GameSetup, options: GameOptions): GameState {
  const cellTypes = options.cellTypes ?? createDefaultCellTypeRegistry()
  const random = options.random ?? Math.random
  const problems = validateGameSetupFull(setup, cellTypes)
  if (problems.length > 0) throw new Error(`Invalid game setup: ${problems.join('; ')}`)

  let bag = createBag(setup.languages, random)
  const racks: Letter[][] = []
  for (let i = 0; i < setup.players.length; i += 1) {
    const draw = drawLetters(bag, RACK_SIZE)
    racks.push(draw.drawn)
    bag = draw.bag
  }

  return {
    board: setup.board,
    letters: Array.from({ length: setup.board.cells.length }, () => null),
    bag,
    racks,
    languages: setup.languages,
    players: setup.players.map((player, id) => ({ id, name: player.name, score: 0 })),
    currentPlayerIndex: 0,
    status: 'in-progress',
    passStreak: 0,
    winners: [],
    env: { dictionary: options.dictionary, cellTypes, random },
  }
}
