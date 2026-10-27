import {
  createDefaultBoard,
  createGame,
  decodePlayableBoardShare,
  exchangeTiles,
  passTurn,
  placeMove,
  type ActionError,
  type GameState,
  type Random,
  type RoomEngine,
  type RoomEngineMoveResult,
  type RoomError,
} from '@/core'
import type { DictionaryStore } from './dictionaries'

/**
 * THE seam to the Lexcraft rules (plan section 7). The only server file that
 * calls `createGame` / `placeMove` / `exchangeTiles` / `passTurn`. A later swap
 * to the rule-pack registry changes only this file.
 *
 * `RoomEngine.start` is synchronous, so the word lists of the room's
 * languages must already be in the store (`rooms-service` awaits
 * `DictionaryStore.ensure` when a room is created).
 */

const toRoomError = (error: ActionError): RoomError =>
  error.words
    ? { code: error.code, message: error.message, words: error.words }
    : { code: error.code, message: error.message }

const busy = (message: string): { ok: false; error: RoomError } => ({
  ok: false,
  error: { code: 'server-busy', message },
})

export function createRoomEngine(options: {
  readonly dictionaries: DictionaryStore
  /** Shuffles the bag and exchanges; a CSPRNG in production. */
  readonly random: Random
}): RoomEngine {
  const { dictionaries, random } = options
  return {
    start({ config, playerNames }) {
      const dictionary = dictionaries.dictionaryFor(config.languages)
      if (!dictionary) return busy('The word list is not available right now. Try again in a few minutes')

      let board = createDefaultBoard()
      if (config.boardPayload !== undefined) {
        const decoded = decodePlayableBoardShare(config.boardPayload)
        if (!decoded.ok) return { ok: false, error: { code: 'invalid-message', message: decoded.error } }
        board = decoded.board
      }
      try {
        const game = createGame(
          { players: playerNames.map((name) => ({ name })), languages: config.languages, board },
          { dictionary, random },
        )
        return { ok: true, game }
      } catch (error) {
        return busy(error instanceof Error ? error.message : 'Could not start the game')
      }
    },
    place(game: GameState, placements): RoomEngineMoveResult {
      const result = placeMove(game, placements)
      if (!result.ok) return { ok: false, error: toRoomError(result.error) }
      return {
        ok: true,
        game: result.state,
        summary: { kind: 'place', words: result.words.map((word) => word.text), score: result.score },
      }
    },
    exchange(game, letters) {
      const result = exchangeTiles(game, letters)
      if (!result.ok) return { ok: false, error: toRoomError(result.error) }
      return { ok: true, game: result.state, summary: { kind: 'exchange', count: letters.length } }
    },
    pass(game) {
      const result = passTurn(game)
      if (!result.ok) return { ok: false, error: toRoomError(result.error) }
      return { ok: true, game: result.state, summary: { kind: 'pass' } }
    },
  }
}
