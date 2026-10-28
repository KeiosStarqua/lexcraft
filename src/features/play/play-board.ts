import {
  createDefaultBoard,
  decodeBoardSharePayload,
  hasStartCell,
  type Board,
  type PackId,
} from '@/core'
import type { PlaySearch } from './search-schema'

/** The `board` search param of /play is not a playable board. */
export class InvalidBoardError extends Error {
  constructor(reason: string) {
    super(`This board cannot be played: ${reason}`)
    this.name = 'InvalidBoardError'
  }
}

/**
 * The board of a play link: the custom `board` payload, else the default board
 * of `width`×`height`. A payload written for another pack (share payload v2) is
 * refused; a Lexcraft (v1) payload is a plain board and plays in any mode.
 */
export function resolvePlayBoard(
  search: Pick<PlaySearch, 'board' | 'width' | 'height'> & { mode?: PackId | undefined },
): Board {
  if (search.board === undefined) return createDefaultBoard(search.width, search.height)
  const result = decodeBoardSharePayload(search.board)
  if (!result.ok) throw new InvalidBoardError(result.error)
  if (result.pack !== 'lexcraft' && result.pack !== (search.mode ?? 'lexcraft')) {
    throw new InvalidBoardError(`this board link was made for the "${result.pack}" mode`)
  }
  // Lexcraft keeps its own message; other packs decide what a board needs in `validateSetup`.
  if ((search.mode ?? 'lexcraft') === 'lexcraft' && !hasStartCell(result.board)) {
    throw new InvalidBoardError('This board has no start cell, so it cannot be played')
  }
  return result.board
}
