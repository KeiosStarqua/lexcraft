import { describe, expect, test } from 'bun:test'
import { scrabbleLikePack, type ScrabbleLikeMove } from '@/core'
import { across, blank, dictionaryOf, newSession, tile, withBag, withRack, withTiles } from './helpers'

const place = (placements: ReturnType<typeof across>): ScrabbleLikeMove => ({ kind: 'place', placements })
const apply = scrabbleLikePack.applyMove

function ok(s: ReturnType<typeof newSession>, move: ScrabbleLikeMove) {
  const result = apply(s, move)
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result
}

const bagOf = (n: number) => Array.from({ length: n }, () => tile('E'))

describe('setup', () => {
  test('deals 7 tiles to each player from a bag of 100 (en)', () => {
    const s = newSession({ players: 3 })
    expect(s.pack.racks.map((rack) => rack.length)).toEqual([7, 7, 7])
    expect(s.pack.bag.length).toBe(100 - 21)
    expect(s.players.map((p) => p.score)).toEqual([0, 0, 0])
  })

  test('validateSetup reports problems; createState throws on them', () => {
    const base = newSession().setup
    expect(scrabbleLikePack.validateSetup(base, base.config as never)).toEqual([])
    expect(scrabbleLikePack.validateSetup({ ...base, players: [] }, base.config as never).length).toBeGreaterThan(0)
    expect(scrabbleLikePack.validateSetup({ ...base, languages: [] }, base.config as never).length).toBeGreaterThan(0)
    expect(scrabbleLikePack.validateSetup({ ...base, languages: ['fr'] }, base.config as never).length).toBeGreaterThan(0)
    expect(scrabbleLikePack.validateSetup({ ...base, pack: 'lexcraft' }, base.config as never).length).toBeGreaterThan(0)
    expect(scrabbleLikePack.validateSetup(base, { fullRackBonus: -1 } as never).length).toBeGreaterThan(0)
    const noStart = { ...base, board: { ...base.board, cells: base.board.cells.map(() => 'plain') } }
    expect(scrabbleLikePack.validateSetup(noStart, base.config as never)).toContain('Board needs at least one start cell')
    expect(() => scrabbleLikePack.createState(noStart, newSession().pack.env)).toThrow()
  })

  test('parseConfig fills defaults and rejects bad or unknown settings', () => {
    expect(scrabbleLikePack.parseConfig({})).toEqual({ ok: true, value: scrabbleLikePack.defaultConfig() })
    expect(scrabbleLikePack.defaultConfig()).toEqual({
      fullRackBonus: 50, exchangeMinBag: 7, maxScorelessTurns: null, endAdjustment: 'standard',
    })
    expect(scrabbleLikePack.parseConfig({ fullRackBonus: 0 })).toMatchObject({ ok: true, value: { fullRackBonus: 0 } })
    for (const bad of [{ fullRackBonus: 1.5 }, { exchangeMinBag: -1 }, { maxScorelessTurns: 0 }, { endAdjustment: 'x' }, { nope: 1 }, [], 'x']) {
      expect(scrabbleLikePack.parseConfig(bad).ok).toBe(false)
    }
  })

  test('dictionary needs follow the chosen languages', () => {
    const s = newSession({ languages: ['en', 'vi'] })
    expect(scrabbleLikePack.dictionaryNeeds(s.pack.config, s.setup)).toEqual({
      mode: 'validate-words',
      languages: ['en', 'vi'],
    })
  })
})

describe('placement rules (shared geometry)', () => {
  test('the first play must cover the start cell; later plays must connect', () => {
    const s = withRack(newSession(), [tile('C'), tile('A'), tile('T')])
    expect(apply(s, place(across(0, 0, 'CAT')))).toMatchObject({ ok: false, error: { code: 'must-cover-start' } })
    const played = ok(s, place(across(3, 4, 'CAT')))
    const next = withRack(played.state, [tile('D'), tile('O'), tile('G')])
    expect(apply(next, place(across(0, 8, 'DOG')))).toMatchObject({ ok: false, error: { code: 'not-connected' } })
  })

  test('letters not in the rack are refused; a blank needs a blank tile', () => {
    const s = withRack(newSession(), [tile('C'), tile('A'), tile('T')])
    expect(apply(s, place(across(3, 4, 'DOG')))).toMatchObject({ ok: false, error: { code: 'letter-not-in-rack' } })
    expect(apply(s, place(across(3, 4, 'CAT', [1])))).toMatchObject({
      ok: false,
      error: { code: 'letter-not-in-rack', message: 'You do not have a blank tile' },
    })
  })

  test('a play refills the rack from the bag and passes the turn', () => {
    const s = withBag(withRack(newSession(), [tile('C'), tile('A'), tile('T'), tile('S'), tile('S'), tile('S'), tile('S')]), bagOf(10))
    const { state } = ok(s, place(across(3, 4, 'CAT')))
    expect(state.pack.racks[0]?.length).toBe(7)
    expect(state.pack.bag.length).toBe(7)
    expect(state.currentPlayerIndex).toBe(1)
    expect(state.turn).toBe(1)
  })

  test('the input session is never mutated', () => {
    const s = withRack(newSession(), [tile('C'), tile('A'), tile('T')])
    const before = JSON.stringify(scrabbleLikePack.serialize(s))
    ok(s, place(across(3, 4, 'CAT')))
    apply(s, place(across(0, 0, 'CAT')))
    expect(JSON.stringify(scrabbleLikePack.serialize(s))).toBe(before)
  })
})

describe('dictionary and blanks', () => {
  const dictionary = dictionaryOf('CAT')

  test('a blank is checked as its assigned letter', () => {
    const rack = [tile('C', 3), blank(), tile('T', 1)]
    const s = withRack(newSession({ dictionary }), rack)
    expect(ok(s, place(across(3, 4, 'CAT', [1]))).state.pack.letters[4 * 9 + 4]).toEqual({ letter: 'A', blank: true, value: 0 })
    expect(apply(s, place(across(3, 4, 'CUT', [1])))).toMatchObject({
      ok: false,
      error: { code: 'invalid-word', words: ['CUT'] },
    })
  })

  test('an invalid word is refused without changing anything', () => {
    const s = withRack(newSession({ dictionary }), [tile('D'), tile('O'), tile('G')])
    expect(scrabbleLikePack.validateMove(s, place(across(3, 4, 'DOG')))).toMatchObject({ ok: false, error: { code: 'invalid-word' } })
  })

  test('a placed blank counts 0 when the word is extended later', () => {
    const s = withRack(newSession(), [tile('C', 3), blank(), tile('T', 1)])
    const played = ok(s, place(across(3, 4, 'CAT', [1]))).state
    const next = withRack({ ...played, currentPlayerIndex: 0 }, [tile('S', 1)])
    expect(ok(next, place([{ x: 6, y: 4, letter: 'S' }])).score).toBe(3 + 0 + 1 + 1)
  })
})

describe('exchange', () => {
  const rack = [tile('A'), tile('B'), tile('C'), tile('D'), tile('E'), tile('F'), tile('G')]

  test('refused when the bag has fewer than exchangeMinBag tiles', () => {
    const small = withBag(withRack(newSession(), rack), bagOf(6))
    expect(apply(small, { kind: 'exchange', tiles: [{ letter: 'A' }] })).toMatchObject({
      ok: false,
      error: { code: 'bag-too-small' },
    })
    expect(scrabbleLikePack.legalMoveKinds(small)).toEqual(['place', 'pass'])
  })

  test('allowed with exactly exchangeMinBag tiles; the swapped tiles go back into the bag', () => {
    const s = withBag(withRack(newSession(), rack), bagOf(7))
    const result = ok(s, { kind: 'exchange', tiles: [{ letter: 'A' }, { letter: 'B' }] })
    expect(result.state.pack.racks[0]?.map((t) => t.letter).sort()).toEqual(['C', 'D', 'E', 'E', 'E', 'F', 'G'])
    expect(result.state.pack.bag.length).toBe(7)
    expect(result.state.pack.bag.filter((t) => t.letter === 'A' || t.letter === 'B').length).toBe(2)
    expect(result.state.currentPlayerIndex).toBe(1)
    expect(scrabbleLikePack.legalMoveKinds(s)).toEqual(['place', 'exchange', 'pass'])
  })

  test('exchangeMinBag is configurable and a blank can be exchanged', () => {
    const s = withBag(withRack(newSession({ config: { exchangeMinBag: 2 } }), [blank(), ...rack.slice(0, 6)]), bagOf(2))
    const result = ok(s, { kind: 'exchange', tiles: [{ letter: '', blank: true }] })
    expect(result.state.pack.racks[0]?.some((t) => t.blank)).toBe(false)
    expect(result.state.pack.bag.some((t) => t.blank)).toBe(true)
  })

  test('refused for nothing selected or tiles not in the rack', () => {
    const s = withBag(withRack(newSession(), rack), bagOf(20))
    expect(apply(s, { kind: 'exchange', tiles: [] })).toMatchObject({ ok: false, error: { code: 'no-tiles' } })
    expect(apply(s, { kind: 'exchange', tiles: [{ letter: 'Z' }] })).toMatchObject({ ok: false, error: { code: 'letter-not-in-rack' } })
  })
})

describe('end of game', () => {
  /** P1 holds one tile (S), the bag is empty, P2 holds Q(10) and A(1). */
  function lastTile(config: Parameters<typeof newSession>[0] = {}) {
    let s = newSession(config)
    s = withTiles(s, [[4, 4, tile('A', 1)], [5, 4, tile('B', 3)]])
    s = withBag(s, [])
    s = withRack(s, [tile('S', 1)], 0)
    s = withRack(s, [tile('Q', 10), tile('A', 1)], 1)
    return { ...s, players: s.players.map((p, i) => ({ ...p, score: i === 0 ? 10 : 12 })) }
  }
  const out = place([{ x: 6, y: 4, letter: 'S' }])

  test('standard: going out with an empty bag ends the game; the others lose their rack, the player out gains it', () => {
    const result = ok(lastTile(), out)
    expect(result.score).toBe(5) // ABS = 1 + 3 + 1
    const s = result.state
    expect(s.status).toBe('finished')
    expect(s.players.map((p) => p.score)).toEqual([10 + 5 + 11, 12 - 11])
    expect(s.winners).toEqual([0])
    expect(s.pack.endReport).toEqual({
      reason: 'rack-out',
      adjustments: [{ player: 0, remaining: 0, delta: 11 }, { player: 1, remaining: 11, delta: -11 }],
    })
    expect(result.events.at(-1)).toEqual({ type: 'finished', winners: [0] })
    expect(apply(s, { kind: 'pass' })).toMatchObject({ ok: false, error: { code: 'game-over' } })
  })

  test('none: the end changes no score', () => {
    const s = ok(lastTile({ config: { endAdjustment: 'none' } }), out).state
    expect(s.status).toBe('finished')
    expect(s.players.map((p) => p.score)).toEqual([15, 12])
    expect(s.pack.endReport?.adjustments.map((a) => a.delta)).toEqual([0, 0])
    expect(s.winners).toEqual([0])
  })

  test('the adjustment can change the winner', () => {
    const base = lastTile()
    const behind = { ...base, players: base.players.map((p, i) => ({ ...p, score: i === 0 ? 0 : 14 })) }
    const s = ok(behind, out).state
    expect(s.players.map((p) => p.score)).toEqual([0 + 5 + 11, 14 - 11])
    expect(s.winners).toEqual([0])
  })

  test('a player does not go out while the bag still has tiles', () => {
    const s = ok(withBag(lastTile(), [tile('E')]), out).state
    expect(s.status).toBe('in-progress')
    expect(s.pack.racks[0]?.length).toBe(1)
  })

  test('passes: when every player passes in a row the game ends and each player loses their own rack', () => {
    let s = withRack(newSession(), [tile('Z', 10)], 0)
    s = withRack(s, [tile('Q', 10), tile('A', 1)], 1)
    const first = ok(s, { kind: 'pass' }).state
    expect(first.status).toBe('in-progress')
    const last = ok(first, { kind: 'pass' }).state
    expect(last.status).toBe('finished')
    expect(last.players.map((p) => p.score)).toEqual([-10, -11])
    expect(last.pack.endReport).toMatchObject({ reason: 'passes' })
    expect(last.winners).toEqual([0])
  })

  test('passes with endAdjustment none leave scores alone', () => {
    let s = newSession({ config: { endAdjustment: 'none' } })
    s = ok(s, { kind: 'pass' }).state
    s = ok(s, { kind: 'pass' }).state
    expect(s.status).toBe('finished')
    expect(s.players.map((p) => p.score)).toEqual([0, 0])
    expect(s.winners).toEqual([0, 1])
  })

  test('a play resets the scoreless streak; a solo pass ends the game', () => {
    let s = withRack(newSession(), [tile('C'), tile('A'), tile('T')])
    s = ok(s, { kind: 'pass' }).state
    expect(s.pack.passStreak).toBe(1)
    s = ok(withRack(s, [tile('C'), tile('A'), tile('T')]), place(across(3, 4, 'CAT'))).state
    expect(s.pack.passStreak).toBe(0)
    expect(ok(newSession({ players: 1 }), { kind: 'pass' }).state.status).toBe('finished')
  })

  test('maxScorelessTurns sets the pass limit; an exchange resets the pass count', () => {
    let s = withBag(newSession({ config: { maxScorelessTurns: 3 } }), bagOf(20))
    s = withRack(s, [tile('A')], 0)
    s = ok(s, { kind: 'pass' }).state
    s = ok(s, { kind: 'pass' }).state
    expect(s.status).toBe('in-progress')
    s = ok(withRack(s, [tile('A')]), { kind: 'exchange', tiles: [{ letter: 'A' }] }).state
    expect(s.status).toBe('in-progress')
    expect(s.pack.passStreak).toBe(0)
    for (let i = 0; i < 3; i += 1) s = ok(s, { kind: 'pass' }).state
    expect(s.status).toBe('finished')
  })
})

describe('legal moves', () => {
  test('none after the game ends', () => {
    const s = ok(newSession({ players: 1 }), { kind: 'pass' }).state
    expect(scrabbleLikePack.legalMoveKinds(s)).toEqual([])
    expect(scrabbleLikePack.isFinished(s)).toBe(true)
  })
})
