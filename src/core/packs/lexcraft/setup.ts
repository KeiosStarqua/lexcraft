import type { Board } from '../../board'
import type { LanguageCode } from '../../dictionary'

/** DESIGN.md (Locked): 1–4 local players, solo or pass-and-play. */
export const MIN_PLAYERS = 1
export const MAX_PLAYERS = 4

export interface PlayerSetup {
  readonly name: string
}

export interface GameSetup {
  readonly players: readonly PlayerSetup[]
  /** Chosen at game start; at least one. */
  readonly languages: readonly LanguageCode[]
  readonly board: Board
}

/** Returns human-readable problems; empty means the setup is valid. */
export function validateGameSetup(setup: GameSetup): string[] {
  const problems: string[] = []
  if (setup.players.length < MIN_PLAYERS || setup.players.length > MAX_PLAYERS) {
    problems.push(`Players must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}`)
  }
  if (setup.languages.length < 1) problems.push('Choose at least one language')
  return problems
}

export function defaultPlayerName(index: number): string {
  return `Player ${index + 1}`
}
