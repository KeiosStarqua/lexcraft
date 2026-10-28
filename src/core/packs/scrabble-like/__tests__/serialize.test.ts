import { describe, expect, test } from 'bun:test'
import {
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  fromSessionSnapshot,
  getRulePack,
  scrabbleLikePack,
  toSessionSnapshot,
  type PackEnv,
  type ScrabbleLikeMove,
  type ScrabbleLikeSession,
} from '@/core'
import { across, blank, newSession, plain9, tile, withRack } from './helpers'

const env = (seed = 1): PackEnv => ({
  dictionary: createStubDictionary(),
  cellTypes: createDefaultCellTypeRegistry(),
  random: createSeededRandom(seed),
})

function played(): ScrabbleLikeSession {
  const s = withRack(newSession({ board: plain9([[5, 4, 'letter-2']]) }), [tile('C', 3), blank(), tile('T', 1)])
  const result = scrabbleLikePack.applyMove(s, { kind: 'place', placements: across(3, 4, 'CAT', [1]) })
  if (!result.ok) throw new Error(result.error.message)
  return result.state
}

const strip = (s: ScrabbleLikeSession) => ({ ...s, pack: { ...s.pack, env: undefined } })

describe('serialize', () => {
  test('round-trips a fresh and a played state (deep equal, env aside)', () => {
    for (const s of [newSession({ players: 3, languages: ['en', 'vi'] }), played()]) {
      const json = JSON.parse(JSON.stringify(scrabbleLikePack.serialize(s)))
      const back = scrabbleLikePack.deserialize(json, env())
      expect(back.ok).toBe(true)
      if (back.ok) expect(strip(back.value)).toEqual(strip(s))
    }
  })

  test('a finished game keeps its end report', () => {
    let s = newSession({ players: 1 })
    const result = scrabbleLikePack.applyMove(s, { kind: 'pass' })
    if (!result.ok) throw new Error('pass failed')
    s = result.state
    const back = scrabbleLikePack.deserialize(JSON.parse(JSON.stringify(scrabbleLikePack.serialize(s))), env())
    expect(back.ok && back.value.pack.endReport).toEqual(s.pack.endReport)
    expect(back.ok && back.value.status).toBe('finished')
  })

  test('a restored game keeps playing', () => {
    const back = scrabbleLikePack.deserialize(JSON.parse(JSON.stringify(scrabbleLikePack.serialize(played()))), env())
    if (!back.ok) throw new Error(back.error)
    expect(scrabbleLikePack.applyMove(back.value, { kind: 'pass' }).ok).toBe(true)
  })

  test('the session snapshot round-trips through the registry', () => {
    const s = played()
    const snapshot = JSON.parse(JSON.stringify(toSessionSnapshot(s)))
    expect(snapshot).toMatchObject({ format: 'lexcraft.session', version: 1, pack: 'scrabble-like' })
    const restored = fromSessionSnapshot(snapshot, env())
    expect(restored.ok && restored.value.pack).toBe(getRulePack('scrabble-like'))
    if (restored.ok) expect(strip(restored.value.state as ScrabbleLikeSession)).toEqual(strip(s))
  })

  test('bad saved data is rejected, never thrown', () => {
    const good = JSON.parse(JSON.stringify(scrabbleLikePack.serialize(played())))
    const mutate = (fn: (copy: Record<string, any>) => void) => {
      const copy = structuredClone(good)
      fn(copy)
      return scrabbleLikePack.deserialize(copy, env())
    }
    for (const bad of [null, 'x', 5, [], {}, { ...good, pack: 'lexcraft' }, { ...good, packVersion: 99 }]) {
      expect(scrabbleLikePack.deserialize(bad, env()).ok).toBe(false)
    }
    expect(mutate((c) => { c.state.letters.pop() }).ok).toBe(false)
    expect(mutate((c) => { c.state.letters[0] = { letter: '', value: 1 } }).ok).toBe(false)
    expect(mutate((c) => { c.state.bag = 'x' }).ok).toBe(false)
    expect(mutate((c) => { c.state.bag[0] = { letter: 'A', value: -1 } }).ok).toBe(false)
    expect(mutate((c) => { c.state.racks.pop() }).ok).toBe(false)
    expect(mutate((c) => { c.state.racks[0] = Array.from({ length: 9 }, () => ({ letter: 'A', value: 1 })) }).ok).toBe(false)
    expect(mutate((c) => { c.state.scorelessStreak = -1 }).ok).toBe(false)
    expect(mutate((c) => { c.state.endReport = { reason: 'passes', adjustments: [] } }).ok).toBe(false)
    expect(mutate((c) => { c.setup.config = { fullRackBonus: -5 } }).ok).toBe(false)
    expect(mutate((c) => { c.setup.languages = [] }).ok).toBe(false)
    expect(mutate((c) => { c.state.letters[0] = { letter: 'A', blank: true, value: 3 } }).ok).toBe(false)
  })
})

describe('seeded determinism', () => {
  const setup = newSession().setup

  test('the same seed gives the same bag and racks; another seed differs', () => {
    const a = scrabbleLikePack.createState(setup, env(11))
    const b = scrabbleLikePack.createState(setup, env(11))
    const c = scrabbleLikePack.createState(setup, env(12))
    expect(strip(a)).toEqual(strip(b))
    expect(a.pack.racks).not.toEqual(c.pack.racks)
  })

  test('the same moves from the same seed give the same states', () => {
    const run = () => {
      let s = scrabbleLikePack.createState(setup, env(3))
      const moves: ScrabbleLikeMove[] = [{ kind: 'pass' }, { kind: 'exchange', tiles: [{ letter: s.pack.racks[1]?.[0]?.letter ?? 'A', ...(s.pack.racks[1]?.[0]?.blank ? { blank: true } : {}) }] }]
      for (const move of moves) {
        const result = scrabbleLikePack.applyMove(s, move)
        if (result.ok) s = result.state
      }
      return JSON.stringify(scrabbleLikePack.serialize(s))
    }
    expect(run()).toBe(run())
  })
})
