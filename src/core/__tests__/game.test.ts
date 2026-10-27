import { describe, expect, test } from 'bun:test'
import {
  createStubDictionary,
  exchangeTiles,
  passTurn,
  placeMove,
  RACK_SIZE,
  tableTotal,
  EN_FREQUENCIES,
  VI_FREQUENCIES,
  type Dictionary,
} from '@/core'
import { across, down, newGame, withCells, withLetters, withRack } from './helpers'
import { createDefaultBoard } from '@/core'

const CENTER = 7

describe('createGame', () => {
  test('deals racks of 7 from a shuffled bag and starts in progress', () => {
    const state = newGame({ players: 3 })
    expect(state.status).toBe('in-progress')
    expect(state.racks.map((r) => r.length)).toEqual([7, 7, 7])
    expect(state.bag.length).toBe(tableTotal(EN_FREQUENCIES) - 21)
    expect(state.letters.every((l) => l === null)).toBe(true)
    expect(state.players.map((p) => p.score)).toEqual([0, 0, 0])
    expect(state.currentPlayerIndex).toBe(0)
  })

  test('is reproducible with a seeded random', () => {
    expect(newGame().racks).toEqual(newGame().racks)
  })

  test('multi-language bag sums the tables; unsupported languages throw', () => {
    const state = newGame({ languages: ['en', 'vi'] })
    expect(state.bag.length + 14).toBe(tableTotal(EN_FREQUENCIES) + tableTotal(VI_FREQUENCIES))
    expect(() => newGame({ languages: ['fr'] })).toThrow()
  })

  test('rejects a board without a start cell', () => {
    const board = withCells(createDefaultBoard(), [[CENTER, CENTER, 'plain']])
    expect(() => newGame({ board })).toThrow(/start/)
  })

  test('letter tables are about 100 letters', () => {
    expect(tableTotal(EN_FREQUENCIES)).toBe(104)
    expect(tableTotal(VI_FREQUENCIES)).toBe(100)
  })
})

describe('placeMove', () => {
  test('first move must cover the start cell', () => {
    const state = withRack(newGame(), [...'CATSDOG'])
    const result = placeMove(state, across(0, 0, 'CAT'))
    expect(result).toMatchObject({ ok: false, error: { code: 'must-cover-start' } })
  })

  test('valid first move scores, refills the rack and passes the turn', () => {
    const state = withRack(newGame(), [...'CATSDOG'])
    const result = placeMove(state, across(6, CENTER, 'CAT'))
    if (!result.ok) throw new Error(result.error.message)
    expect(result.score).toBe(3)
    expect(result.state.players[0]?.score).toBe(3)
    expect(result.state.racks[0]?.length).toBe(RACK_SIZE)
    expect(result.state.bag.length).toBe(state.bag.length - 3)
    expect(result.state.currentPlayerIndex).toBe(1)
    expect(result.state.letters[CENTER * 15 + 6]).toBe('C')
  })

  test('rejects letters not in the rack, non-line, gaps, blocked and occupied cells', () => {
    const base = withRack(newGame(), [...'CATSDOG'])
    expect(placeMove(base, across(6, CENTER, 'ZIT'))).toMatchObject({ error: { code: 'letter-not-in-rack' } })
    expect(placeMove(base, [{ x: 7, y: 7, letter: 'C' }, { x: 8, y: 8, letter: 'A' }])).toMatchObject({
      error: { code: 'not-in-line' },
    })
    expect(placeMove(base, [{ x: 6, y: 7, letter: 'C' }, { x: 8, y: 7, letter: 'A' }])).toMatchObject({
      error: { code: 'gap' },
    })
    expect(placeMove(base, [])).toMatchObject({ error: { code: 'no-tiles' } })

    const blocked = withRack(newGame({ board: withCells(createDefaultBoard(), [[8, 7, 'blocked']]) }), [...'CATSDOG'])
    expect(placeMove(blocked, across(6, CENTER, 'CAT'))).toMatchObject({ error: { code: 'blocked-cell' } })

    const occupied = withLetters(base, [[6, 7, 'X']])
    expect(placeMove(occupied, across(6, CENTER, 'CAT'))).toMatchObject({ error: { code: 'occupied-cell' } })
  })

  test('later moves must connect to existing letters (disconnected play is illegal)', () => {
    const state = withRack(withLetters(newGame(), [[6, 7, 'C'], [7, 7, 'A'], [8, 7, 'T']]), [...'DOGSXYZ'])
    const result = placeMove(state, across(0, 0, 'DOG'))
    expect(result).toMatchObject({ ok: false, error: { code: 'not-connected' } })
  })

  test('connected play forms main word and cross words; existing letters are reused', () => {
    // CAT on row 7; play S below T... "TO" down plus nothing else
    let state = withRack(withLetters(newGame(), [[6, 7, 'C'], [7, 7, 'A'], [8, 7, 'T']]), [...'OSDGXYZ'])
    const down1 = placeMove(state, down(8, 7, 'TO')) // T already there, O new
    if (!down1.ok) throw new Error(down1.error.message)
    expect(down1.words.map((w) => w.text)).toEqual(['TO'])
    expect(down1.state.racks[0]).not.toContain('T')
    expect(down1.score).toBe(2)

    // Parallel play under CAT forming cross words: row 8 x=6..7 "OS"? cross: CO, AS
    state = withRack(state, [...'OSDGXYZ'])
    const parallel = placeMove(state, across(6, 8, 'OS'))
    if (!parallel.ok) throw new Error(parallel.error.message)
    expect(parallel.words.map((w) => w.text).sort()).toEqual(['AS', 'CO', 'OS'])
  })

  test('single tile extending a word scores all formed words', () => {
    const state = withRack(withLetters(newGame(), [[6, 7, 'C'], [7, 7, 'A'], [8, 7, 'T']]), [...'SDOGXYZ'])
    const result = placeMove(state, [{ x: 9, y: 7, letter: 's' }])
    if (!result.ok) throw new Error(result.error.message)
    expect(result.words.map((w) => w.text)).toEqual(['CATS'])
    expect(result.score).toBe(4)
  })

  test('dictionary is injected: invalid words are rejected with the word list', () => {
    const dictionary: Dictionary = { has: (w) => w === 'CAT' }
    const state = withRack(newGame({ dictionary }), [...'CATSDOG'])
    expect(placeMove(state, across(6, CENTER, 'CAT')).ok).toBe(true)
    const bad = placeMove(state, across(5, CENTER, 'DOGS'))
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid-word', words: ['DOGS'] } })
  })

  test('stub dictionary accepts alphabetic words of 2+ letters only', () => {
    const d = createStubDictionary()
    expect(d.has('ab')).toBe(true)
    expect(d.has('Đường')).toBe(true)
    expect(d.has('a')).toBe(false)
    expect(d.has('a1')).toBe(false)
  })

  test('scoring applies letter and word multipliers only for newly placed tiles', () => {
    // Row 7: x=5 letter-2, x=6 letter-3, x=7 start, x=8 word-2, x=9 word-3
    const board = withCells(createDefaultBoard(), [
      [5, 7, 'letter-2'],
      [6, 7, 'letter-3'],
      [8, 7, 'word-2'],
      [9, 7, 'word-3'],
    ])
    const state = withRack(newGame({ board }), [...'CATSDOG'])
    // CATS at x=5..8: len 4 + (2-1) + (3-1) = 7, ×2 (word-2 at x=8) = 14
    const first = placeMove(state, across(5, CENTER, 'CATS'))
    if (!first.ok) throw new Error(first.error.message)
    expect(first.score).toBe(14)

    // Existing letters do not reapply multipliers: extend with D at x=9 (word-3, new).
    // CATSD: len 5, existing C,S get no letter bonus, word factor only from new D: ×3 = 15
    const second = placeMove(withRack(first.state, [...'DOGXYZQ'], 1), [{ x: 9, y: 7, letter: 'D' }])
    if (!second.ok) throw new Error(second.error.message)
    expect(second.score).toBe(15)
  })

  test('cross words get their own multipliers; word multiplier applies to every word it touches', () => {
    // Existing CAT at row 7 x=6..8. New tiles down column 9? Use word-2 under A at (7,8).
    const board = withCells(createDefaultBoard(), [[7, 8, 'word-2'], [7, 9, 'letter-3']])
    const state = withRack(withLetters(newGame({ board }), [[6, 7, 'C'], [7, 7, 'A'], [8, 7, 'T']]), [...'TOGSXYZ'])
    // Down from A: A,T,O at (7,7..9) -> "ATO": len 3 + (3-1) = 5, ×2 = 10
    const result = placeMove(state, down(7, 7, 'ATO'))
    if (!result.ok) throw new Error(result.error.message)
    expect(result.words.map((w) => w.text)).toEqual(['ATO'])
    expect(result.score).toBe(10)
  })

  test('game ends when the player empties the rack with an empty bag', () => {
    const base = withRack(newGame({ players: 2 }), [...'CAT'])
    const state = { ...base, bag: [] }
    const result = placeMove(state, across(6, CENTER, 'CAT'))
    if (!result.ok) throw new Error(result.error.message)
    expect(result.state.status).toBe('finished')
    expect(result.state.winners).toEqual([0])
    expect(placeMove(result.state, across(6, 8, 'CAT'))).toMatchObject({ error: { code: 'game-over' } })
  })
})

describe('exchangeTiles', () => {
  test('swaps letters with the bag, keeps rack size and bag size, passes the turn', () => {
    const state = withRack(newGame(), [...'ABCDEFG'])
    const result = exchangeTiles(state, ['A', 'B'])
    if (!result.ok) throw new Error(result.error.message)
    const rack = result.state.racks[0] ?? []
    expect(rack.length).toBe(7)
    expect(result.state.bag.length).toBe(state.bag.length)
    expect(result.state.currentPlayerIndex).toBe(1)
    expect(result.state.passStreak).toBe(0)
    expect(rack.slice(0, 5)).toEqual([...'CDEFG'])
  })

  test('rejects letters not in rack, empty selection and an empty bag', () => {
    const state = withRack(newGame(), [...'ABCDEFG'])
    expect(exchangeTiles(state, ['Z'])).toMatchObject({ error: { code: 'letter-not-in-rack' } })
    expect(exchangeTiles(state, [])).toMatchObject({ error: { code: 'no-tiles' } })
    expect(exchangeTiles({ ...state, bag: [] }, ['A'])).toMatchObject({ error: { code: 'bag-too-small' } })
    expect(exchangeTiles({ ...state, bag: ['Q'] }, ['A', 'B'])).toMatchObject({ error: { code: 'bag-too-small' } })
  })
})

describe('passTurn', () => {
  test('game ends after every player passes in a row', () => {
    let state = newGame({ players: 3 })
    for (let i = 0; i < 2; i += 1) {
      const r = passTurn(state)
      if (!r.ok) throw new Error(r.error.message)
      state = r.state
      expect(state.status).toBe('in-progress')
    }
    expect(state.passStreak).toBe(2)
    const last = passTurn(state)
    if (!last.ok) throw new Error(last.error.message)
    expect(last.state.status).toBe('finished')
    expect(last.state.winners).toEqual([0, 1, 2])
    expect(passTurn(last.state)).toMatchObject({ ok: false, error: { code: 'game-over' } })
  })

  test('a place or exchange resets the pass streak', () => {
    let state = newGame({ players: 2 })
    const passed = passTurn(state)
    if (!passed.ok) throw new Error('pass failed')
    state = withRack(passed.state, [...'CATSDOG'])
    const placed = placeMove(state, across(6, CENTER, 'CAT'))
    if (!placed.ok) throw new Error(placed.error.message)
    expect(placed.state.passStreak).toBe(0)
    expect(placed.state.status).toBe('in-progress')
  })

  test('a solo game ends on the first pass', () => {
    const r = passTurn(newGame({ players: 1 }))
    if (!r.ok) throw new Error('pass failed')
    expect(r.state.status).toBe('finished')
  })
})
