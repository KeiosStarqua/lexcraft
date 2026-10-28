import { DEFAULT_CELL_TYPES } from '../cells'
import { DEFAULT_PACK_ID, PACK_IDS, type PackId } from '../schema/pack-id'
import { isValidBoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE, type Board } from './board'
import { hasStartCell } from './board-edit'
import type { ParseBoardResult } from './board-json'

/**
 * Compact share payload for a board, for links (DESIGN.md, Locked).
 *
 * Bytes: `[1 (version), width, height, ...cells]`, where every cell is its
 * index in `DEFAULT_CELL_TYPES` (3 bits, MSB first, last byte zero-padded).
 * The bytes are written as base64url without padding. A 25×25 board is 318
 * characters. It needs no compression API and no network, so it works offline.
 * Built-in catalog ids only, like board JSON v1.
 */
const SHARE_VERSION = 1
/**
 * Payload v2 is v1 with a pack byte after the version: `[2, pack, width,
 * height, ...cells]`, where `pack` is the index in `PACK_IDS` (append-only).
 * Only boards of a pack other than Lexcraft are written as v2; v1 links keep
 * decoding to Lexcraft boards.
 */
const SHARE_VERSION_PACK = 2
const BITS_PER_CELL = 3
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const CATALOG_IDS = DEFAULT_CELL_TYPES.map((type) => type.id)

/** Length of the payload text of the largest Lexcraft (v1) board, 25×25. */
export const MAX_SHARE_PAYLOAD_LENGTH = payloadLength(MAX_BOARD_SIZE * MAX_BOARD_SIZE, 3)
/** Same for payload v2 (one extra pack byte); use it to bound a `board` URL param of any pack. */
export const MAX_PACK_SHARE_PAYLOAD_LENGTH = payloadLength(MAX_BOARD_SIZE * MAX_BOARD_SIZE, 4)

function payloadLength(cellCount: number, headerBytes: number): number {
  const bytes = headerBytes + Math.ceil((cellCount * BITS_PER_CELL) / 8)
  return Math.ceil((bytes * 4) / 3)
}

/**
 * Encodes a board as URL-safe text. A Lexcraft board (the default pack) is
 * written as payload v1, byte-identical to before; any other pack as v2.
 * Throws `RangeError` for ids outside the built-in catalog.
 */
export function encodeBoardShare(board: Board, pack: PackId = DEFAULT_PACK_ID): string {
  const header = pack === DEFAULT_PACK_ID ? 3 : 4
  const bytes = new Uint8Array(header + Math.ceil((board.cells.length * BITS_PER_CELL) / 8))
  if (pack === DEFAULT_PACK_ID) {
    bytes[0] = SHARE_VERSION
  } else {
    bytes[0] = SHARE_VERSION_PACK
    bytes[1] = PACK_IDS.indexOf(pack)
  }
  bytes[header - 2] = board.width
  bytes[header - 1] = board.height
  board.cells.forEach((id, cell) => {
    const index = CATALOG_IDS.indexOf(id)
    if (index < 0) throw new RangeError(`Cell type "${id}" cannot be shared`)
    for (let bit = 0; bit < BITS_PER_CELL; bit += 1) {
      if ((index >> (BITS_PER_CELL - 1 - bit)) & 1) {
        const position = cell * BITS_PER_CELL + bit
        bytes[header + (position >> 3)] = (bytes[header + (position >> 3)] ?? 0) | (0x80 >> (position & 7))
      }
    }
  })
  return toBase64Url(bytes)
}

export type DecodeBoardSharePayloadResult =
  | { readonly ok: true; readonly board: Board; readonly pack: PackId }
  | { readonly ok: false; readonly error: string }

/**
 * Decodes `encodeBoardShare` output (v1 or v2) with the pack it was written
 * for (v1 = Lexcraft). Never throws; bad text returns `{ ok: false, error }`.
 */
export function decodeBoardSharePayload(text: string): DecodeBoardSharePayloadResult {
  const bytes = fromBase64Url(text.trim())
  if (bytes === null || bytes.length < 3) return { ok: false, error: 'Board link is not valid' }
  const version = bytes[0]
  if (version !== SHARE_VERSION && version !== SHARE_VERSION_PACK) {
    return { ok: false, error: `Unsupported board link version: ${String(version)}` }
  }
  const header = version === SHARE_VERSION ? 3 : 4
  if (bytes.length < header) return { ok: false, error: 'Board link is not valid' }
  let pack: PackId = DEFAULT_PACK_ID
  if (version === SHARE_VERSION_PACK) {
    const id = PACK_IDS[bytes[1] ?? -1]
    if (id === undefined) return { ok: false, error: `Unknown pack in board link: ${String(bytes[1])}` }
    pack = id
  }
  const width = bytes[header - 2] ?? 0
  const height = bytes[header - 1] ?? 0
  if (!isValidBoardSize(width, height)) {
    return {
      ok: false,
      error: `Board width and height must be integers from ${MIN_BOARD_SIZE} to ${MAX_BOARD_SIZE}`,
    }
  }
  const count = width * height
  if (bytes.length !== header + Math.ceil((count * BITS_PER_CELL) / 8)) {
    return { ok: false, error: 'Board link is truncated or has extra data' }
  }
  const cells: string[] = []
  for (let cell = 0; cell < count; cell += 1) {
    let index = 0
    for (let bit = 0; bit < BITS_PER_CELL; bit += 1) {
      const position = cell * BITS_PER_CELL + bit
      index = (index << 1) | (((bytes[header + (position >> 3)] ?? 0) >> (7 - (position & 7))) & 1)
    }
    const id = CATALOG_IDS[index]
    if (id === undefined) return { ok: false, error: `Unknown cell type in board link: ${index}` }
    cells.push(id)
  }
  return { ok: true, board: { width, height, cells }, pack }
}

/**
 * Decodes a share payload and returns only the board (any pack). Use
 * `decodeBoardSharePayload` to learn the pack. Never throws.
 */
export function decodeBoardShare(text: string): ParseBoardResult {
  const result = decodeBoardSharePayload(text)
  return result.ok ? { ok: true, board: result.board } : result
}

/** `decodeBoardShare` plus the rule that a playable board has a start cell (DESIGN.md, Locked). */
export function decodePlayableBoardShare(text: string): ParseBoardResult {
  const result = decodeBoardShare(text)
  if (result.ok && !hasStartCell(result.board)) {
    return { ok: false, error: 'This board has no start cell, so it cannot be played' }
  }
  return result
}

function toBase64Url(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += ALPHABET[(chunk >> 18) & 63]
    out += ALPHABET[(chunk >> 12) & 63]
    if (i + 1 < bytes.length) out += ALPHABET[(chunk >> 6) & 63]
    if (i + 2 < bytes.length) out += ALPHABET[chunk & 63]
  }
  return out
}

function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4))
  let buffer = 0
  let bits = 0
  let out = 0
  for (const char of text) {
    const value = ALPHABET.indexOf(char)
    if (value < 0) return null
    buffer = (buffer << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[out] = (buffer >> bits) & 0xff
      out += 1
      buffer &= (1 << bits) - 1
    }
  }
  return bytes
}
