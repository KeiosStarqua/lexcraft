import { createDefaultCellTypeRegistry, type CellTypeRegistry } from '../cells'
import { isValidBoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE, type Board } from './board'

/** Board JSON v1 (DESIGN.md, Locked). Built-in registry ids only. */
export interface BoardJsonV1 {
  readonly version: 1
  readonly width: number
  readonly height: number
  /** Row-major cell type ids, length `width * height`. */
  readonly cells: readonly string[]
}

export type ParseBoardResult =
  | { readonly ok: true; readonly board: Board }
  | { readonly ok: false; readonly error: string }

export function serializeBoard(board: Board): BoardJsonV1 {
  return { version: 1, width: board.width, height: board.height, cells: [...board.cells] }
}

/**
 * Parses board JSON v1 from a JSON string or an already-parsed value. Unknown
 * versions, bad sizes, wrong cell counts and cell ids missing from the
 * registry are rejected.
 */
export function parseBoard(
  input: unknown,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): ParseBoardResult {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input)
    } catch {
      return { ok: false, error: 'Board is not valid JSON' }
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: 'Board must be a JSON object' }
  }
  const { version, width, height, cells } = value as Record<string, unknown>
  if (version !== 1) return { ok: false, error: `Unsupported board version: ${String(version)}` }
  if (typeof width !== 'number' || typeof height !== 'number' || !isValidBoardSize(width, height)) {
    return {
      ok: false,
      error: `Board width and height must be integers from ${MIN_BOARD_SIZE} to ${MAX_BOARD_SIZE}`,
    }
  }
  if (!Array.isArray(cells) || cells.length !== width * height) {
    return { ok: false, error: `Board cells must be an array of ${width * height} ids` }
  }
  for (const id of cells) {
    if (typeof id !== 'string') return { ok: false, error: 'Board cells must be strings' }
    if (!registry.has(id)) return { ok: false, error: `Unknown cell type: ${id}` }
  }
  return { ok: true, board: { width, height, cells: cells as string[] } }
}
