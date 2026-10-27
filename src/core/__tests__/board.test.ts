import { describe, expect, test } from 'bun:test'
import {
  createBoard,
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  getCell,
  normalizeWord,
  parseBoard,
  serializeBoard,
  stripTones,
} from '@/core'
import { withCells } from './helpers'

describe('default board', () => {
  test('is 15×15, all plain except a centre start', () => {
    const board = createDefaultBoard()
    expect(board.width).toBe(15)
    expect(board.height).toBe(15)
    expect(getCell(board, 7, 7)).toBe('start')
    expect(board.cells.filter((id) => id === 'plain').length).toBe(224)
  })

  test('enforces 5×5 to 25×25', () => {
    expect(() => createBoard(4, 10)).toThrow()
    expect(() => createBoard(10, 26)).toThrow()
    expect(createBoard(5, 25).cells.length).toBe(125)
  })

  test('catalog is the locked set', () => {
    expect(createDefaultCellTypeRegistry().list().map((t) => t.id)).toEqual([
      'plain', 'blocked', 'start', 'letter-2', 'letter-3', 'word-2', 'word-3',
    ])
  })
})

describe('board JSON v1', () => {
  test('round-trips through object and string', () => {
    const board = withCells(createDefaultBoard(9, 7), [[0, 0, 'word-3'], [1, 0, 'blocked'], [2, 3, 'letter-2']])
    const json = serializeBoard(board)
    expect(json.version).toBe(1)
    expect(json.cells.length).toBe(63)
    expect(parseBoard(json)).toEqual({ ok: true, board })
    expect(parseBoard(JSON.stringify(json))).toEqual({ ok: true, board })
  })

  test('rejects bad input', () => {
    const good = serializeBoard(createDefaultBoard())
    const bad = (value: unknown) => expect(parseBoard(value).ok).toBe(false)
    bad('not json')
    bad(null)
    bad([])
    bad({ ...good, version: 2 })
    bad({ ...good, width: 4 })
    bad({ ...good, width: 26 })
    bad({ ...good, cells: good.cells.slice(1) })
    bad({ ...good, cells: [...good.cells.slice(1), 'sample-blocked'] })
    bad({ ...good, cells: [...good.cells.slice(1), 5] })
  })
})

describe('word normalization', () => {
  test('en uppercases A–Z; vi keeps NFC and strips tones on demand', () => {
    expect(normalizeWord('café', 'en')).toBe('CAFE')
    expect(normalizeWord('viêt'.normalize('NFD'), 'vi')).toBe('VIÊT'.normalize('NFC'))
    expect(stripTones('Việt Nam')).toBe('Viêt Nam')
    expect(stripTones('đường')).toBe('đương')
  })
})
