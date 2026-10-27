import { createDefaultBoard, decodePlayableBoardShare, type Board } from '@/core'
import type { PlaySearch } from './search-schema'

/** The `board` search param of /play is not a playable board. */
export class InvalidBoardError extends Error {
  constructor(reason: string) {
    super(`This board cannot be played: ${reason}`)
    this.name = 'InvalidBoardError'
  }
}

/** The board of a play link: the custom `board` payload, else the default board of `width`×`height`. */
export function resolvePlayBoard(search: Pick<PlaySearch, 'board' | 'width' | 'height'>): Board {
  if (search.board === undefined) return createDefaultBoard(search.width, search.height)
  const result = decodePlayableBoardShare(search.board)
  if (!result.ok) throw new InvalidBoardError(result.error)
  return result.board
}
