import { getRulePack, type AnyRulePack, type Board, type DictionaryNeeds, type SessionSetup } from '@/core'
import { resolvePlayBoard } from './play-board'
import type { PlaySearch } from './search-schema'

/** The chosen mode cannot start a game (for example a pack that is not implemented yet). */
export class PackSetupError extends Error {
  constructor(problems: readonly string[]) {
    super(`This game cannot be started: ${problems.join('; ')}`)
    this.name = 'PackSetupError'
  }
}

export interface ResolvedPlay {
  readonly pack: AnyRulePack
  readonly setup: SessionSetup
  readonly board: Board
  readonly needs: DictionaryNeeds
}

/**
 * Turns the /play search params into a pack and its `SessionSetup`. Throws
 * `InvalidBoardError` for a bad board (as before). Pack-level problems are
 * returned by `assertPlayable`, which the loader runs after the word lists
 * are loaded so existing error messages keep their order.
 */
export function resolvePlaySetup(search: PlaySearch): ResolvedPlay {
  const pack = getRulePack(search.mode)
  const board = resolvePlayBoard(search)
  const setup: SessionSetup = {
    pack: pack.id,
    players: search.names.map((name) => ({ name })),
    languages: search.languages,
    board,
    config: pack.defaultConfig(),
    ...(search.puzzle === undefined ? {} : { data: { puzzle: search.puzzle } }),
  }
  return { pack, setup, board, needs: pack.dictionaryNeeds(setup.config, setup) }
}

/** Throws `PackSetupError` when the pack reports problems with the setup. */
export function assertPlayable({ pack, setup }: ResolvedPlay): void {
  const problems = pack.validateSetup(setup, setup.config)
  if (problems.length > 0) throw new PackSetupError(problems)
}
