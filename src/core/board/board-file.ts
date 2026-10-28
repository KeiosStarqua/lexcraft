import { createDefaultCellTypeRegistry, type CellTypeRegistry } from '../cells'
import { DEFAULT_PACK_ID, isPackId, PACK_IDS, type PackId } from '../schema/pack-id'
import { isValidBoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE, type Board } from './board'

/** Board JSON v1: the Lexcraft board file (DESIGN.md, Locked). Built-in registry ids only. */
export interface BoardJsonV1 {
  readonly version: 1
  readonly width: number
  readonly height: number
  /** Row-major cell type ids, length `width * height`. */
  readonly cells: readonly string[]
}

/** Board JSON v2: v1 plus the rule pack, its config and its pack-owned data. */
export interface BoardJsonV2 {
  readonly version: 2
  readonly pack: PackId
  readonly width: number
  readonly height: number
  readonly cells: readonly string[]
  readonly config: unknown
  readonly data: unknown
}

/** A board with the pack it is meant for. `config` / `data` are validated by the pack, not here. */
export interface BoardFile {
  readonly pack: PackId
  readonly board: Board
  readonly config: unknown
  readonly data: unknown
}

export type ParseBoardFileResult =
  | { readonly ok: true; readonly file: BoardFile }
  | { readonly ok: false; readonly error: string }

/** True when `config` and `data` are what a v1 file means: nothing. */
function isDefaultPayload(value: unknown): boolean {
  if (value === null || value === undefined) return true
  return (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as Record<string, unknown>).length === 0
  )
}

export function serializeBoard(board: Board): BoardJsonV1 {
  return { version: 1, width: board.width, height: board.height, cells: [...board.cells] }
}

/**
 * Writes v1 for a Lexcraft board with the default config, so existing files
 * and the editor round-trip are byte-identical; v2 only when the pack is not
 * Lexcraft or the config / data is non-default.
 */
export function serializeBoardFile(file: BoardFile): BoardJsonV1 | BoardJsonV2 {
  if (file.pack === DEFAULT_PACK_ID && isDefaultPayload(file.config) && isDefaultPayload(file.data)) {
    return serializeBoard(file.board)
  }
  const { board } = file
  return {
    version: 2,
    pack: file.pack,
    width: board.width,
    height: board.height,
    cells: [...board.cells],
    config: file.config ?? {},
    data: file.data ?? null,
  }
}

/**
 * Parses board JSON v1 or v2 from a JSON string or an already-parsed value. A
 * v1 file is a Lexcraft board with an empty config. Unknown versions, unknown
 * pack ids, bad sizes, wrong cell counts and cell ids missing from the
 * registry are rejected. Never throws.
 */
export function parseBoardFile(
  input: unknown,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): ParseBoardFileResult {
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
  const record = value as Record<string, unknown>
  const { version, width, height, cells } = record
  if (version !== 1 && version !== 2) {
    return { ok: false, error: `Unsupported board version: ${String(version)}` }
  }
  let pack: PackId = DEFAULT_PACK_ID
  if (version === 2) {
    if (!isPackId(record.pack)) {
      return { ok: false, error: `Unknown pack: ${String(record.pack)} (known: ${PACK_IDS.join(', ')})` }
    }
    pack = record.pack
  }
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
  return {
    ok: true,
    file: {
      pack,
      board: { width, height, cells: cells as string[] },
      config: version === 2 ? (record.config ?? {}) : {},
      data: version === 2 ? (record.data ?? null) : null,
    },
  }
}
