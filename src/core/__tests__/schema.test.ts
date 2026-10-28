import { describe, expect, test } from 'bun:test'
import {
  createBoard,
  createDefaultBoard,
  decodeBoardShare,
  decodeBoardSharePayload,
  encodeBoardShare,
  isPackId,
  MAX_PACK_SHARE_PAYLOAD_LENGTH,
  MAX_SHARE_PAYLOAD_LENGTH,
  PACK_IDS,
  parseBoard,
  parseBoardFile,
  parseSnapshotHeader,
  serializeBoard,
  serializeBoardFile,
  setCell,
} from '@/core'
import { withCells } from './helpers'

describe('pack ids', () => {
  test('order is append-only (share payload v2 indexes it)', () => {
    expect(PACK_IDS).toEqual(['lexcraft', 'crossword', 'scrabble-like'])
    expect(isPackId('crossword')).toBe(true)
    expect(isPackId('chess')).toBe(false)
    expect(isPackId(1)).toBe(false)
  })
})

describe('board file v1 / v2', () => {
  const board = withCells(createDefaultBoard(9, 7), [[0, 0, 'word-3'], [1, 0, 'blocked'], [2, 3, 'letter-2']])

  test('a v1 file parses as a lexcraft board and serializes byte-identically', () => {
    const text = JSON.stringify(serializeBoard(board))
    const parsed = parseBoardFile(text)
    expect(parsed).toEqual({ ok: true, file: { pack: 'lexcraft', board, config: {}, data: null } })
    if (!parsed.ok) throw new Error(parsed.error)
    expect(JSON.stringify(serializeBoardFile(parsed.file))).toBe(text)
  })

  test('v1 key order is the one the editor has always written', () => {
    expect(Object.keys(serializeBoardFile({ pack: 'lexcraft', board, config: {}, data: null }))).toEqual([
      'version', 'width', 'height', 'cells',
    ])
  })

  test('v2 round-trips pack, config and data', () => {
    const file = { pack: 'crossword' as const, board, config: { hints: true }, data: { title: 'Mini 1' } }
    const json = serializeBoardFile(file)
    expect(json.version).toBe(2)
    expect(parseBoardFile(JSON.stringify(json))).toEqual({ ok: true, file })
    expect(parseBoardFile(json)).toEqual({ ok: true, file })
  })

  test('v2 is written only when the pack or payload is not the Lexcraft default', () => {
    expect(serializeBoardFile({ pack: 'lexcraft', board, config: { x: 1 }, data: null }).version).toBe(2)
    expect(serializeBoardFile({ pack: 'lexcraft', board, config: {}, data: { a: 1 } }).version).toBe(2)
    expect(serializeBoardFile({ pack: 'scrabble-like', board, config: {}, data: null }).version).toBe(2)
    expect(serializeBoardFile({ pack: 'lexcraft', board, config: undefined, data: undefined }).version).toBe(1)
  })

  test('a v2 lexcraft file with the default payload is accepted', () => {
    const json = { ...serializeBoard(board), version: 2, pack: 'lexcraft' }
    expect(parseBoardFile(json).ok).toBe(true)
  })

  test('parseBoard accepts v2 and returns the board', () => {
    const json = serializeBoardFile({ pack: 'scrabble-like', board, config: {}, data: null })
    expect(parseBoard(json)).toEqual({ ok: true, board })
  })

  test('rejects an unknown pack, a missing pack, unknown versions and bad v2 content', () => {
    const base = { ...serializeBoard(board), version: 2, pack: 'lexcraft', config: {}, data: null }
    const bad = (value: unknown) => expect(parseBoardFile(value).ok).toBe(false)
    bad({ ...base, pack: 'chess' })
    bad({ ...base, pack: undefined })
    bad({ ...base, pack: 7 })
    bad({ ...base, version: 3 })
    bad({ ...base, version: 0 })
    bad({ ...base, width: 4 })
    bad({ ...base, cells: base.cells.slice(1) })
    bad({ ...base, cells: [...base.cells.slice(1), 'sample-blocked'] })
    bad('{')
    bad(null)
    expect(parseBoardFile({ ...base, pack: 'chess' })).toMatchObject({ error: expect.stringContaining('Unknown pack') })
  })
})

describe('share payload v1 / v2', () => {
  test('v1 links written before the packs existed decode unchanged', () => {
    // Pinned from the pre-pack encoder: 5×5 all plain, and a 7×6 board with word-3 and blocked cells.
    expect(encodeBoardShare(createBoard(5, 5))).toBe('AQUFAAAAAAAAAAAAAA')
    const mixed = setCell(setCell(createDefaultBoard(7, 6), 0, 0, 'word-3'), 1, 0, 'blocked')
    expect(encodeBoardShare(mixed)).toBe('AQcGxAAAAAAAAAAAQAAAAAAAAA')
    expect(decodeBoardShare('AQUFAAAAAAAAAAAAAA')).toEqual({ ok: true, board: createBoard(5, 5) })
    expect(decodeBoardSharePayload('AQcGxAAAAAAAAAAAQAAAAAAAAA')).toEqual({ ok: true, board: mixed, pack: 'lexcraft' })
  })

  test('a lexcraft board is still written as v1 (first byte 1)', () => {
    expect(encodeBoardShare(createDefaultBoard())).toStartWith('AQ')
    expect(encodeBoardShare(createDefaultBoard(), 'lexcraft')).toBe(encodeBoardShare(createDefaultBoard()))
  })

  test('v2 round-trips board and pack', () => {
    const board = withCells(createDefaultBoard(11, 9), [[0, 0, 'word-3'], [4, 4, 'letter-3'], [10, 8, 'blocked']])
    for (const pack of ['crossword', 'scrabble-like'] as const) {
      const text = encodeBoardShare(board, pack)
      expect(decodeBoardSharePayload(text)).toEqual({ ok: true, board, pack })
      expect(decodeBoardShare(text)).toEqual({ ok: true, board })
    }
  })

  test('v2 starts with a version byte 2 and the pack index', () => {
    // [2, 1, 5, 5, ...] → base64url "AgEFBQ"
    expect(encodeBoardShare(createBoard(5, 5), 'crossword')).toStartWith('AgEFBQ')
  })

  test('largest boards fit the documented lengths', () => {
    expect(encodeBoardShare(createBoard(25, 25)).length).toBe(MAX_SHARE_PAYLOAD_LENGTH)
    expect(encodeBoardShare(createBoard(25, 25), 'scrabble-like').length).toBe(MAX_PACK_SHARE_PAYLOAD_LENGTH)
  })

  test('rejects an unknown pack byte, truncated and padded v2 payloads', () => {
    const board = createBoard(5, 5)
    const good = encodeBoardShare(board, 'scrabble-like')
    expect(decodeBoardSharePayload(good).ok).toBe(true)
    const payload = (...head: number[]) =>
      Buffer.from([...head, ...new Array<number>(10).fill(0)]).toString('base64url')
    expect(decodeBoardSharePayload(payload(2, 2, 5, 5)).ok).toBe(true) // control: scrabble-like
    expect(decodeBoardSharePayload(payload(2, 3, 5, 5))).toMatchObject({ ok: false, error: expect.stringContaining('Unknown pack') })
    expect(decodeBoardSharePayload(good.slice(0, -4)).ok).toBe(false)
    expect(decodeBoardSharePayload(`${good}AAAA`).ok).toBe(false)
    expect(decodeBoardSharePayload(payload(3, 1, 5, 5)).ok).toBe(false) // version 3
    expect(decodeBoardSharePayload('Ag').ok).toBe(false)
  })
})

describe('session snapshot header', () => {
  const good = { format: 'lexcraft.session', version: 1, pack: 'lexcraft', setup: {}, state: {} } as const

  test('accepts snapshot v1 for a known pack', () => {
    expect(parseSnapshotHeader(good)).toEqual({ ok: true, value: good })
    expect(parseSnapshotHeader(JSON.stringify(good)).ok).toBe(true)
  })

  test('rejects an unknown pack, other formats and versions, and non-objects', () => {
    const bad = (value: unknown) => expect(parseSnapshotHeader(value).ok).toBe(false)
    bad({ ...good, pack: 'chess' })
    bad({ ...good, format: 'other' })
    bad({ ...good, version: 2 })
    bad({ ...good, setup: null })
    bad({ ...good, state: undefined })
    bad('nope')
    bad([])
    bad(null)
  })
})
