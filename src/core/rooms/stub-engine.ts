import { createDefaultBoard, decodePlayableBoardShare } from '../board'
import { createStubDictionary } from '../dictionary'
import {
  createGame,
  exchangeTiles,
  passTurn,
  placeMove,
  type ActionError,
  type GameState,
} from '../game'
import type { Random } from '../tiles'
import type { RoomEngine, RoomEngineMoveResult, RoomError } from './types'

const toRoomError = (error: ActionError): RoomError =>
  error.words
    ? { code: error.code, message: error.message, words: error.words }
    : { code: error.code, message: error.message }

/**
 * Engine for tests and offline UI work: the real core functions with the
 * permissive stub dictionary. The server's `room-engine.ts` (R2) is the real
 * adapter with the language word lists.
 */
export function createStubRoomEngine(options: { readonly random?: Random } = {}): RoomEngine {
  return {
    start({ config, playerNames }) {
      let board = createDefaultBoard()
      if (config.boardPayload !== undefined) {
        const decoded = decodePlayableBoardShare(config.boardPayload)
        if (!decoded.ok) return { ok: false, error: { code: 'invalid-message', message: decoded.error } }
        board = decoded.board
      }
      try {
        const game = createGame(
          { players: playerNames.map((name) => ({ name })), languages: config.languages, board },
          { dictionary: createStubDictionary(), random: options.random },
        )
        return { ok: true, game }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not start the game'
        return { ok: false, error: { code: 'server-busy', message } }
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
