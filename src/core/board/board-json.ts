import { createDefaultCellTypeRegistry, type CellTypeRegistry } from '../cells'
import type { Board } from './board'
import { parseBoardFile } from './board-file'

export type { BoardJsonV1 } from './board-file'
export { serializeBoard } from './board-file'

export type ParseBoardResult =
  | { readonly ok: true; readonly board: Board }
  | { readonly ok: false; readonly error: string }

/**
 * Parses board JSON (v1 or v2) from a JSON string or an already-parsed value
 * and returns only the board. Use `parseBoardFile` to also get the pack,
 * config and data of a v2 file.
 */
export function parseBoard(
  input: unknown,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): ParseBoardResult {
  const result = parseBoardFile(input, registry)
  return result.ok ? { ok: true, board: result.file.board } : result
}
