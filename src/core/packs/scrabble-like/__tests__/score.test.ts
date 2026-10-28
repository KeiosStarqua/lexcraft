import { describe, expect, test } from 'bun:test'
import { scrabbleLikePack, type ScrabbleLikeMove } from '@/core'
import { across, blank, down, newSession, plain9, tile, withRack, withTiles } from './helpers'

const place = (placements: ReturnType<typeof across>): ScrabbleLikeMove => ({ kind: 'place', placements })

function play(s: ReturnType<typeof newSession>, move: ScrabbleLikeMove) {
  const result = scrabbleLikePack.applyMove(s, move)
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result
}

const CAT = [tile('C', 3), tile('A', 1), tile('T', 1)]

describe('scrabble-like scoring (hand computed)', () => {
  test('plain cells: the sum of the tile values', () => {
    const s = withRack(newSession(), CAT)
    expect(play(s, place(across(3, 4, 'CAT'))).score).toBe(5)
  })

  test('letter factor applies to the value of the tile on the cell, not to the count', () => {
    // C(3) on a plain start cell, A(1) on letter-2, T(1): 3 + 1*2 + 1 = 6
    const s = withRack(newSession({ board: plain9([[5, 4, 'letter-2']]) }), CAT)
    expect(play(s, place(across(4, 4, 'CAT'))).score).toBe(6)
    // the same factor on the high tile: 3*2 + 1 + 1 = 8
    const high = withRack(newSession({ board: plain9([[4, 4, 'start'], [3, 4, 'letter-2']]) }), CAT)
    expect(play(high, place(across(3, 4, 'CAT'))).score).toBe(8)
  })

  test('letter-3 triples the value', () => {
    const s = withRack(newSession({ board: plain9([[3, 4, 'letter-3']]) }), CAT)
    expect(play(s, place(across(3, 4, 'CAT'))).score).toBe(3 * 3 + 1 + 1)
  })

  test('word factor applies to the whole word, letter and word premiums combine', () => {
    const w2 = withRack(newSession({ board: plain9([[6, 4, 'word-2']]) }), CAT)
    expect(play(w2, place(across(4, 4, 'CAT'))).score).toBe((3 + 1 + 1) * 2)
    const both = withRack(newSession({ board: plain9([[5, 4, 'letter-2'], [6, 4, 'word-3']]) }), CAT)
    expect(play(both, place(across(4, 4, 'CAT'))).score).toBe((3 + 1 * 2 + 1) * 3)
  })

  test('two word premiums in one word multiply', () => {
    const s = withRack(newSession({ board: plain9([[3, 4, 'word-2'], [5, 4, 'word-3']]) }), CAT)
    expect(play(s, place(across(3, 4, 'CAT'))).score).toBe((3 + 1 + 1) * 6)
  })

  test('only new tiles trigger their cell: an old tile on a premium cell counts face value', () => {
    // A is already on a word-2 cell; C and T are new on plain cells.
    let s = newSession({ board: plain9([[5, 4, 'word-2']]) })
    s = withTiles(s, [[5, 4, tile('A', 1)]])
    s = withRack(s, [tile('C', 3), tile('T', 1)])
    expect(play(s, place([{ x: 4, y: 4, letter: 'C' }, { x: 6, y: 4, letter: 'T' }])).score).toBe(3 + 1 + 1)
  })

  test('a cross word reuses the word premium of the new tile and old tiles count face value', () => {
    // O(5) is on the board at (6,3). I(2) at (5,4) and N(3) at (6,4) (word-2) make IN across and ON down.
    let s = newSession({ board: plain9([[6, 4, 'word-2']]) })
    s = withTiles(s, [[6, 3, tile('O', 5)]])
    s = withRack(s, [tile('I', 2), tile('N', 3)])
    const result = play(s, place(across(5, 4, 'IN')))
    expect(result.score).toBe((2 + 3) * 2 + (5 + 3) * 2)
    const scored = result.events.find((event) => event.type === 'scored')
    expect(scored).toMatchObject({ total: 26, words: [{ text: 'IN', score: 10 }, { text: 'ON', score: 16 }] })
  })

  test('a play that extends a word scores the whole word, old tiles at face value', () => {
    let s = newSession()
    s = withTiles(s, [[4, 4, tile('C', 3)], [5, 4, tile('A', 1)]])
    s = withRack(s, [tile('T', 1)])
    expect(play(s, place([{ x: 6, y: 4, letter: 'T' }])).score).toBe(5)
  })

  test('a blank scores 0, also on a premium cell, and keeps the assigned letter on the board', () => {
    const s = withRack(newSession({ board: plain9([[5, 4, 'letter-3']]) }), [tile('C', 3), blank(), tile('T', 1)])
    const result = play(s, place(across(4, 4, 'CAT', [1])))
    expect(result.score).toBe(3 + 0 + 1)
    expect(result.state.pack.letters[4 * 9 + 5]).toEqual({ letter: 'A', blank: true, value: 0 })
  })

  test('a blank under a word premium still lets the word multiply the other tiles', () => {
    const s = withRack(newSession({ board: plain9([[6, 4, 'word-3']]) }), [tile('C', 3), blank(), tile('T', 1)])
    expect(play(s, place(across(4, 4, 'CAT', [1]))).score).toBe((3 + 0 + 1) * 3)
  })
})

describe('full-rack bonus', () => {
  const seven = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter) => tile(letter))

  test('+50 when one play uses all 7 rack tiles', () => {
    const s = withRack(newSession(), seven)
    const result = play(s, place(across(1, 4, 'ABCDEFG')))
    expect(result.score).toBe(7 + 50)
    expect(result.state.players[0]?.score).toBe(57)
    expect(scrabbleLikePack.scoreMove(s, place(across(1, 4, 'ABCDEFG')))).toMatchObject({
      total: 57,
      bonuses: [{ label: 'Full rack', points: 50 }],
    })
  })

  test('not applied when fewer than 7 tiles are used', () => {
    const s = withRack(newSession(), seven)
    expect(play(s, place(across(2, 4, 'ABCDEF'))).score).toBe(6)
  })

  test('fullRackBonus: 0 disables it and the config value is used', () => {
    const off = withRack(newSession({ config: { fullRackBonus: 0 } }), seven)
    const move = place(across(1, 4, 'ABCDEFG'))
    expect(play(off, move).score).toBe(7)
    expect(scrabbleLikePack.scoreMove(off, move)?.bonuses).toEqual([])
    const big = withRack(newSession({ config: { fullRackBonus: 25 } }), seven)
    expect(play(big, move).score).toBe(7 + 25)
  })

  test('the bonus is added once, on top of the word premiums', () => {
    const s = withRack(newSession({ board: plain9([[1, 4, 'word-2']]) }), seven)
    expect(play(s, place(across(1, 4, 'ABCDEFG'))).score).toBe(7 * 2 + 50)
  })
})

describe('score preview', () => {
  test('scoreMove matches the committed score and ignores the dictionary', () => {
    const s = withRack(newSession({ board: plain9([[5, 4, 'letter-2']]) }), CAT)
    const move = place(across(4, 4, 'CAT'))
    const preview = scrabbleLikePack.scoreMove(s, move)
    expect(preview?.total).toBe(play(s, move).score)
    expect(preview?.words).toEqual([{ text: 'CAT', score: 6 }])
  })

  test('null for geometry or rack problems, and for non-place moves', () => {
    const s = withRack(newSession(), CAT)
    expect(scrabbleLikePack.scoreMove(s, place(across(0, 0, 'CAT')))).toBeNull()
    expect(scrabbleLikePack.scoreMove(s, place(across(3, 4, 'DOG')))).toBeNull()
    expect(scrabbleLikePack.scoreMove(s, { kind: 'pass' })).toBeNull()
  })
})

describe('multi-word plays', () => {
  test('a down play that touches two words sums them all', () => {
    // A(1) at (3,4) and B(3) at (5,4); X(8) at (4,4) joins them into AXB.
    let s = newSession()
    s = withTiles(s, [[3, 4, tile('A', 1)], [5, 4, tile('B', 3)]])
    s = withRack(s, [tile('X', 8)])
    expect(play(s, place([{ x: 4, y: 4, letter: 'X' }])).score).toBe(1 + 8 + 3)
  })

  test('main word plus two cross words', () => {
    // O(5) at (3,4) and U(2) at (5,4); MYS goes across row 5 under them, making OM and US as cross words.
    let s = newSession()
    s = withTiles(s, [[3, 4, tile('O', 5)], [5, 4, tile('U', 2)]])
    s = withRack(s, [tile('M', 3), tile('Y', 4), tile('S', 1)])
    // across row 5: M(3,5) Y(4,5) S(5,5) = MYS; crosses: OM at x=3, US at x=5
    const result = play(s, place(across(3, 5, 'MYS')))
    const words = (result.events.find((event) => event.type === 'scored') as unknown as { words: { text: string; score: number }[] }).words
    expect(words.map((word) => word.text).sort()).toEqual(['MYS', 'OM', 'US'])
    expect(result.score).toBe(3 + 4 + 1 + (5 + 3) + (2 + 1))
  })

  test('uses down() helper too', () => {
    const s = withRack(newSession({ board: plain9([[4, 5, 'letter-2']]) }), [tile('C', 3), tile('A', 1)])
    expect(play(s, place(down(4, 4, 'CA'))).score).toBe(3 + 1 * 2)
  })
})
