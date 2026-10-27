import type { Board } from '../board'
import type { LanguageCode } from '../dictionary'
import { validateGameSetup, type GameSetup } from './setup'

export interface PlayerState {
  readonly id: number
  readonly name: string
  readonly score: number
}

/**
 * Initial skeleton of game state. Tile supply, racks, move validation, scoring
 * and the end condition are Open in DESIGN.md and intentionally absent.
 */
export interface GameState {
  readonly board: Board
  readonly languages: readonly LanguageCode[]
  readonly players: readonly PlayerState[]
  readonly currentPlayerIndex: number
  readonly status: 'in-progress' | 'finished'
}

export function createGameState(setup: GameSetup): GameState {
  const problems = validateGameSetup(setup)
  if (problems.length > 0) throw new Error(`Invalid game setup: ${problems.join('; ')}`)
  return {
    board: setup.board,
    languages: setup.languages,
    players: setup.players.map((player, id) => ({ id, name: player.name, score: 0 })),
    currentPlayerIndex: 0,
    status: 'in-progress',
  }
}
