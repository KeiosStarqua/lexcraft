import { DEFAULT_CELL_TYPES } from '../cells'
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
const BITS_PER_CELL = 3
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const CATALOG_IDS = DEFAULT_CELL_TYPES.map((type) => type.id)

/** Length of the payload text of the largest board (25×25). */
export const MAX_SHARE_PAYLOAD_LENGTH = payloadLength(MAX_BOARD_SIZE * MAX_BOARD_SIZE)

function payloadLength(cellCount: number): number {
  const bytes = 3 + Math.ceil((cellCount * BITS_PER_CELL) / 8)
  return Math.ceil((bytes * 4) / 3)
}

/** Encodes a board as URL-safe text. Throws `RangeError` for ids outside the built-in catalog. */
export function encodeBoardShare(board: Board): string {
  const bytes = new Uint8Array(3 + Math.ceil((board.cells.length * BITS_PER_CELL) / 8))
  bytes[0] = SHARE_VERSION
  bytes[1] = board.width
  bytes[2] = board.height
  board.cells.forEach((id, cell) => {
    const index = CATALOG_IDS.indexOf(id)
    if (index < 0) throw new RangeError(`Cell type "${id}" cannot be shared`)
    for (let bit = 0; bit < BITS_PER_CELL; bit += 1) {
      if ((index >> (BITS_PER_CELL - 1 - bit)) & 1) {
        const position = cell * BITS_PER_CELL + bit
        bytes[3 + (position >> 3)] = (bytes[3 + (position >> 3)] ?? 0) | (0x80 >> (position & 7))
      }
    }
  })
  return toBase64Url(bytes)
}

/** Decodes `encodeBoardShare` output. Never throws; bad text returns `{ ok: false, error }`. */
export function decodeBoardShare(text: string): ParseBoardResult {
  const bytes = fromBase64Url(text.trim())
  if (bytes === null || bytes.length < 3) return { ok: false, error: 'Board link is not valid' }
  if (bytes[0] !== SHARE_VERSION) {
    return { ok: false, error: `Unsupported board link version: ${String(bytes[0])}` }
  }
  const width = bytes[1] ?? 0
  const height = bytes[2] ?? 0
  if (!isValidBoardSize(width, height)) {
    return {
      ok: false,
      error: `Board width and height must be integers from ${MIN_BOARD_SIZE} to ${MAX_BOARD_SIZE}`,
    }
  }
  const count = width * height
  if (bytes.length !== 3 + Math.ceil((count * BITS_PER_CELL) / 8)) {
    return { ok: false, error: 'Board link is truncated or has extra data' }
  }
  const cells: string[] = []
  for (let cell = 0; cell < count; cell += 1) {
    let index = 0
    for (let bit = 0; bit < BITS_PER_CELL; bit += 1) {
      const position = cell * BITS_PER_CELL + bit
      index = (index << 1) | (((bytes[3 + (position >> 3)] ?? 0) >> (7 - (position & 7))) & 1)
    }
    const id = CATALOG_IDS[index]
    if (id === undefined) return { ok: false, error: `Unknown cell type in board link: ${index}` }
    cells.push(id)
  }
  return { ok: true, board: { width, height, cells } }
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
