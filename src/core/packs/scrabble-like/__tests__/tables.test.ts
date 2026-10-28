import { describe, expect, test } from 'bun:test'
import {
  BLANKS_PER_LANGUAGE,
  EN_TILES,
  VI_FREQUENCIES,
  VI_TILES,
  alphabetFor,
  buildTileSet,
  createPremium15Board,
  createSeededRandom,
  createTileBag,
  presetBoard,
  tileSetOf,
  viValueForCount,
  withModeBoard,
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  isStartCell,
  letterFactor,
  wordFactor,
} from '@/core'

describe('tile tables', () => {
  test('en distribution sums to the declared 100 tiles (98 letters + 2 blanks)', () => {
    const set = tileSetOf(EN_TILES)
    expect(set.blanks).toBe(2)
    expect(set.total).toBe(100)
    expect(Object.values(EN_TILES).reduce((sum, { count }) => sum + count, 0)).toBe(98)
  })

  test('en covers A to Z and every letter has a positive value', () => {
    expect(Object.keys(EN_TILES).sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ')
    for (const { value, count } of Object.values(EN_TILES)) {
      expect(Number.isInteger(value) && value >= 1).toBe(true)
      expect(count).toBeGreaterThan(0)
    }
  })

  test('vi covers all 29 letters with a value each, derived by the documented rule', () => {
    const letters = Object.keys(VI_TILES)
    expect(letters).toHaveLength(29)
    for (const [letter, { count, value }] of Object.entries(VI_TILES)) {
      expect(count).toBe(VI_FREQUENCIES[letter] as number)
      expect(value).toBe(viValueForCount(count))
    }
    expect(viValueForCount(9)).toBe(1)
    expect(viValueForCount(6)).toBe(2)
    expect(viValueForCount(3)).toBe(3)
    expect(viValueForCount(2)).toBe(4)
    expect(viValueForCount(1)).toBe(8)
    // rarer = higher
    expect(VI_TILES.Q?.value).toBeGreaterThan(VI_TILES.N?.value as number)
    expect(tileSetOf(VI_TILES).total).toBe(Object.values(VI_FREQUENCIES).reduce((a, b) => a + b, 0) + 2)
  })

  test('multi-language sets sum counts and blanks and keep the first language value for a shared letter', () => {
    const both = buildTileSet(['en', 'vi'])
    expect(both?.blanks).toBe(2 * BLANKS_PER_LANGUAGE)
    expect(both?.letters.A?.count).toBe(9 + 9)
    expect(both?.letters.A?.value).toBe(1)
    expect(both?.letters.Đ?.value).toBe(VI_TILES.Đ?.value)
    expect(buildTileSet(['fr'])).toBeUndefined()
    expect(alphabetFor(['vi'])).toHaveLength(29)
  })

  test('the bag holds every tile with its value, plus blanks, and is reproducible from the seed', () => {
    const bag = createTileBag(['en'], createSeededRandom(5))
    expect(bag).toHaveLength(100)
    expect(bag.filter((t) => t.blank)).toHaveLength(2)
    expect(bag.filter((t) => t.blank).every((t) => t.value === 0 && t.letter === '')).toBe(true)
    expect(bag.filter((t) => !t.blank).every((t) => t.value === EN_TILES[t.letter]?.value)).toBe(true)
    expect(createTileBag(['en'], createSeededRandom(5))).toEqual(bag)
    expect(createTileBag(['en'], createSeededRandom(6))).not.toEqual(bag)
    expect(() => createTileBag(['fr'], createSeededRandom(1))).toThrow()
  })
})

describe('premium preset board', () => {
  const board = createPremium15Board()
  const registry = createDefaultCellTypeRegistry()

  test('15×15, one centre start cell, only catalog ids', () => {
    expect(board.width).toBe(15)
    expect(board.height).toBe(15)
    expect(board.cells).toHaveLength(225)
    expect(board.cells.every((id) => registry.has(id))).toBe(true)
    const starts = board.cells.flatMap((id, i) => (isStartCell(registry.get(id)) ? [i] : []))
    expect(starts).toEqual([7 * 15 + 7])
  })

  test('symmetric across both axes and the diagonal', () => {
    const at = (x: number, y: number) => board.cells[y * 15 + x]
    for (let y = 0; y < 15; y += 1) {
      for (let x = 0; x < 15; x += 1) {
        expect(at(x, y)).toBe(at(14 - x, y))
        expect(at(x, y)).toBe(at(x, 14 - y))
        expect(at(x, y)).toBe(at(y, x))
      }
    }
  })

  test('has letter and word premiums of both strengths and no blocked cells', () => {
    const factors = board.cells.map((id) => registry.get(id))
    expect(factors.some((t) => letterFactor(t) === 2)).toBe(true)
    expect(factors.some((t) => letterFactor(t) === 3)).toBe(true)
    expect(factors.some((t) => wordFactor(t) === 2)).toBe(true)
    expect(factors.some((t) => wordFactor(t) === 3)).toBe(true)
    expect(board.cells.includes('blocked')).toBe(false)
  })

  test('the preset registry entry and the default-board swap', () => {
    expect(presetBoard('premium-15')).toEqual(board)
    expect(presetBoard('nope')).toBeUndefined()
    expect(withModeBoard(createDefaultBoard())).toEqual(board)
    const small = createDefaultBoard(9, 9)
    expect(withModeBoard(small)).toBe(small)
    const custom = { ...createDefaultBoard(), cells: createDefaultBoard().cells.map((id, i) => (i === 0 ? 'word-3' : id)) }
    expect(withModeBoard(custom)).toBe(custom)
  })
})
