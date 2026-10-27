import { describe, expect, test } from 'bun:test'
import {
  clearBoard,
  countStartCells,
  createBoard,
  createDefaultBoard,
  decodeBoardShare,
  DEFAULT_CELL_TYPES,
  encodeBoardShare,
  ensureStartCell,
  getCell,
  hasStartCell,
  MAX_SHARE_PAYLOAD_LENGTH,
  resizeBoard,
  setCell,
} from '@/core'
import { withCells } from './helpers'

describe('resizeBoard', () => {
  test('growing keeps cells in place and adds plain cells right and bottom', () => {
    const board = withCells(createDefaultBoard(5, 5), [[0, 0, 'word-3'], [4, 4, 'blocked']])
    const grown = resizeBoard(board, 8, 6)
    expect(grown.width).toBe(8)
    expect(grown.height).toBe(6)
    expect(getCell(grown, 0, 0)).toBe('word-3')
    expect(getCell(grown, 4, 4)).toBe('blocked')
    expect(getCell(grown, 2, 2)).toBe('start')
    expect(getCell(grown, 7, 5)).toBe('plain')
    expect(countStartCells(grown)).toBe(1)
  })

  test('shrinking crops from the right and bottom', () => {
    const board = withCells(createDefaultBoard(10, 10), [[1, 1, 'letter-2'], [9, 9, 'word-2']])
    const shrunk = resizeBoard(board, 6, 5)
    expect(shrunk.cells.length).toBe(30)
    expect(getCell(shrunk, 1, 1)).toBe('letter-2')
    expect(shrunk.cells).not.toContain('word-2')
  })

  test('re-places a centre start when the crop removed every start', () => {
    const board = createDefaultBoard(15, 15) // start at (7, 7)
    const shrunk = resizeBoard(board, 5, 5)
    expect(getCell(shrunk, 2, 2)).toBe('start')
    expect(countStartCells(shrunk)).toBe(1)
  })

  test('does not invent a start cell on a board that had none', () => {
    const board = setCell(createDefaultBoard(9, 9), 4, 4, 'plain')
    expect(hasStartCell(resizeBoard(board, 12, 12))).toBe(false)
  })

  test('keeps several surviving start cells', () => {
    const board = withCells(createDefaultBoard(9, 9), [[0, 0, 'start']])
    expect(countStartCells(resizeBoard(board, 9, 9))).toBe(2)
  })

  test('rejects sizes outside 5–25', () => {
    const board = createDefaultBoard()
    expect(() => resizeBoard(board, 4, 10)).toThrow(RangeError)
    expect(() => resizeBoard(board, 10, 26)).toThrow(RangeError)
  })
})

describe('start cell helpers', () => {
  test('ensureStartCell adds a centre start only when none exists', () => {
    const none = createBoard(7, 9)
    expect(hasStartCell(none)).toBe(false)
    const fixed = ensureStartCell(none)
    expect(getCell(fixed, 3, 4)).toBe('start')
    expect(ensureStartCell(fixed)).toBe(fixed)
  })

  test('clearBoard resets to plain with a centre start at the same size', () => {
    const board = withCells(createDefaultBoard(8, 6), [[0, 0, 'word-3'], [1, 1, 'blocked']])
    expect(clearBoard(board)).toEqual(createDefaultBoard(8, 6))
  })
})

describe('board share payload', () => {
  const mixed = () => {
    const ids = DEFAULT_CELL_TYPES.map((type) => type.id)
    const board = createBoard(11, 7)
    return { ...board, cells: board.cells.map((_, i) => ids[(i * 5 + (i >> 2)) % ids.length] as string) }
  }

  test('round-trips boards of several shapes', () => {
    for (const board of [createDefaultBoard(), createDefaultBoard(5, 5), createBoard(25, 25), mixed()]) {
      expect(decodeBoardShare(encodeBoardShare(board))).toEqual({ ok: true, board })
    }
  })

  test('is URL-safe and compact', () => {
    const text = encodeBoardShare(mixed())
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(encodeBoardShare(createBoard(25, 25)).length).toBe(MAX_SHARE_PAYLOAD_LENGTH)
    expect(MAX_SHARE_PAYLOAD_LENGTH).toBeLessThan(400)
  })

  test('catalog order is part of the format', () => {
    expect(DEFAULT_CELL_TYPES.map((type) => type.id)).toEqual([
      'plain', 'blocked', 'start', 'letter-2', 'letter-3', 'word-2', 'word-3',
    ])
    // version 1, 5×5, all cells plain (index 0) → 3 header bytes + 10 zero bytes
    expect(encodeBoardShare(createBoard(5, 5))).toBe('AQUFAAAAAAAAAAAAAA')
  })

  test('refuses to encode ids outside the catalog', () => {
    expect(() => encodeBoardShare(withCells(createBoard(5, 5), [[0, 0, 'sample-blocked']]))).toThrow(RangeError)
  })

  test('rejects bad payloads without throwing', () => {
    const good = encodeBoardShare(createDefaultBoard(6, 6))
    const bad = (text: string) => expect(decodeBoardShare(text).ok).toBe(false)
    bad('')
    bad('A')
    bad('not a board!')
    bad(`${good}A`) // extra data
    bad(good.slice(0, -4)) // truncated
    bad(`${good}=`) // padding is not part of the format
    bad('AgUF') // unknown version
    bad('AQQF') // width 4
    bad('AQUZ') // height 25 but cells missing
    // cell index 7 is not in the 7-type catalog
    bad('AQUFf' + 'AAAAAAAAAAAA')
  })

  test('tolerates surrounding whitespace', () => {
    const board = createDefaultBoard(7, 7)
    expect(decodeBoardShare(`  ${encodeBoardShare(board)}\n`)).toEqual({ ok: true, board })
  })
})
