import { describe, expect, test } from 'bun:test'
import {
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  listRulePacks,
  PACK_IDS,
  type AnyRulePack,
  type PackEnv,
  type PackId,
  type SessionEnvelope,
  type SessionSetup,
} from '@/core'

/**
 * The rule-pack contract (plan section 4.1), run against every registered pack:
 * pure and immutable `applyMove`, illegal moves never throw, `serialize` round
 * trips, seed determinism, and `validateSetup`.
 */

const SEED = 31

const envFor = (seed = SEED): PackEnv => ({
  dictionary: createStubDictionary(),
  cellTypes: createDefaultCellTypeRegistry(),
  random: createSeededRandom(seed),
})

type State = SessionEnvelope<{ env: PackEnv; [key: string]: unknown }>
type Move = Record<string, unknown>

interface Fixture {
  setup(): SessionSetup
  /** A move the pack accepts in the fresh state. */
  legal(state: State): Move
  /** Moves the pack must reject (never throw on). */
  illegal(state: State): Move[]
  /** Plays on until the session is finished. */
  finish(pack: AnyRulePack, state: State): State
}

const TWO = [{ name: 'A' }, { name: 'B' }]

/** Rack-and-board packs: the first two non-blank rack letters across the start cell. */
function rackPlace(state: State): Move {
  const racks = state.pack.racks as readonly (readonly unknown[])[]
  const faces = (racks[state.currentPlayerIndex] ?? [])
    .map((tile) => (typeof tile === 'string' ? tile : (tile as { letter: string; blank?: boolean }).blank ? '' : (tile as { letter: string }).letter))
    .filter((letter) => letter !== '')
  const mid = Math.floor(state.setup.board.height / 2)
  const startX = Math.floor(state.setup.board.width / 2)
  return {
    kind: 'place',
    placements: [
      { x: startX, y: mid, letter: faces[0] },
      { x: startX + 1, y: mid, letter: faces[1] },
    ],
  }
}

function passOut(pack: AnyRulePack, state: State): State {
  let current = state
  for (let i = 0; i < 30 && !pack.isFinished(current); i += 1) {
    const outcome = pack.applyMove(current, { kind: 'pass' })
    if (!outcome.ok) throw new Error(`pass failed: ${outcome.error.message}`)
    current = outcome.state
  }
  return current
}

const rackIllegal = (): Move[] => [
  { kind: 'place', placements: [] },
  { kind: 'place', placements: [{ x: -1, y: 0, letter: 'a' }] },
  { kind: 'place', placements: [{ x: 99, y: 99, letter: 'a' }] },
  { kind: 'place', placements: [{ x: 0, y: 0, letter: 'a' }] }, // does not cover the start cell
  { kind: 'exchange', letters: ['#'], tiles: [{ letter: '#' }] },
  { kind: 'exchange', letters: [], tiles: [] },
]

const FIXTURES: Record<PackId, Fixture> = {
  lexcraft: {
    setup: () => ({ pack: 'lexcraft', players: TWO, languages: ['en'], board: createDefaultBoard(), config: {} }),
    legal: rackPlace,
    illegal: rackIllegal,
    finish: passOut,
  },
  'scrabble-like': {
    setup: () => ({ pack: 'scrabble-like', players: TWO, languages: ['en'], board: createDefaultBoard(), config: {} }),
    legal: rackPlace,
    illegal: rackIllegal,
    finish: passOut,
  },
  crossword: {
    setup: () => ({
      pack: 'crossword',
      players: [{ name: 'Solo' }],
      languages: ['en'],
      board: createDefaultBoard(),
      config: {},
      data: { puzzle: 'mini-en-1' },
    }),
    legal: (state) => {
      const solution = state.pack.solution as readonly (string | null)[]
      const index = solution.findIndex((letter) => letter !== null)
      const width = state.setup.board.width
      return { kind: 'set-letter', x: index % width, y: Math.floor(index / width), letter: solution[index] }
    },
    illegal: (state) => {
      const solution = state.pack.solution as readonly (string | null)[]
      const black = solution.findIndex((letter) => letter === null)
      const width = state.setup.board.width
      const white = solution.findIndex((letter) => letter !== null)
      return [
        { kind: 'set-letter', x: -1, y: 0, letter: 'a' },
        { kind: 'set-letter', x: 999, y: 999, letter: 'a' },
        { kind: 'set-letter', x: white % width, y: Math.floor(white / width), letter: '7' },
        ...(black >= 0 ? [{ kind: 'set-letter', x: black % width, y: Math.floor(black / width), letter: 'a' }] : []),
        { kind: 'check', scope: 'nowhere' },
        { kind: 'reveal', scope: 'grid', x: 0, y: 0 },
        { kind: 'pass' },
      ]
    },
    finish: (pack, state) => {
      const solution = state.pack.solution as readonly (string | null)[]
      const width = state.setup.board.width
      let current = state
      solution.forEach((letter, index) => {
        if (letter === null) return
        const outcome = pack.applyMove(current, { kind: 'set-letter', x: index % width, y: Math.floor(index / width), letter })
        if (!outcome.ok) throw new Error(`set-letter failed: ${outcome.error.message}`)
        current = outcome.state
      })
      return current
    },
  },
}

/** Anything a UI bug or a hostile client could hand a pack. */
const GARBAGE: unknown[] = [
  null,
  undefined,
  42,
  'place',
  [],
  {},
  { kind: 'nope' },
  { kind: 'place' },
  { kind: 'place', placements: 'x' },
  { kind: 'place', placements: [null] },
  { kind: 'exchange' },
  { kind: 'set-letter' },
  { kind: 'check' },
  { kind: 'reveal' },
]

const omitEnv = (state: State) => ({ ...state, pack: { ...state.pack, env: undefined } })

/** Deep-freezes everything but the injected collaborators. */
function deepFreeze<T>(value: T, seen = new Set<unknown>()): T {
  if (typeof value !== 'object' || value === null || seen.has(value)) return value
  seen.add(value)
  for (const [key, child] of Object.entries(value)) {
    if (key === 'env') continue
    deepFreeze(child, seen)
  }
  return Object.freeze(value)
}

const clone = <T>(value: T): T => structuredClone(value)

const start = (pack: AnyRulePack, seed = SEED): State => pack.createState(FIXTURES[pack.id as PackId].setup(), envFor(seed)) as State

test('the harness covers every id in PACK_IDS', () => {
  expect(listRulePacks().map((pack) => pack.id)).toEqual([...PACK_IDS])
  expect(Object.keys(FIXTURES).sort()).toEqual([...PACK_IDS].sort())
})

for (const pack of listRulePacks()) {
  const fixture = FIXTURES[pack.id]

  describe(`pack contract: ${pack.id}`, () => {
    test('declares capabilities and a version', () => {
      expect(pack.version).toBeGreaterThanOrEqual(1)
      expect(pack.capabilities.label.length).toBeGreaterThan(0)
      expect(pack.capabilities.players.min).toBeGreaterThanOrEqual(1)
      expect(pack.capabilities.players.max).toBeGreaterThanOrEqual(pack.capabilities.players.min)
      expect(['sequential', 'free']).toContain(pack.turnFlow)
      expect(pack.capabilities.label.toLowerCase()).not.toContain('scrabble')
    })

    test('validateSetup is empty for the default setup and explains a broken one', () => {
      const config = pack.parseConfig(fixture.setup().config)
      expect(config.ok).toBe(true)
      expect(pack.validateSetup(fixture.setup(), config.ok ? config.value : pack.defaultConfig())).toEqual([])
      const none = { ...fixture.setup(), players: [] }
      expect(pack.validateSetup(none, pack.defaultConfig()).length).toBeGreaterThan(0)
      const crowd = { ...fixture.setup(), players: Array.from({ length: 9 }, (_, i) => ({ name: `P${i}` })) }
      expect(pack.validateSetup(crowd, pack.defaultConfig()).length).toBeGreaterThan(0)
    })

    test('parseConfig rejects non-object config without throwing', () => {
      for (const input of ['x', 7, [], { __bogus__: 1 }]) {
        expect(() => pack.parseConfig(input)).not.toThrow()
      }
      expect(pack.parseConfig(pack.defaultConfig()).ok).toBe(true)
    })

    test('createState gives an in-progress envelope with the setup players', () => {
      const state = start(pack)
      expect(state.status).toBe('in-progress')
      expect(state.winners).toEqual([])
      expect(state.turn).toBe(0)
      expect(state.players.map((p) => p.name)).toEqual(fixture.setup().players.map((p) => p.name))
      expect(state.players.every((p) => p.score === 0)).toBe(true)
      expect(pack.isFinished(state)).toBe(false)
      expect(pack.legalMoveKinds(state).length).toBeGreaterThan(0)
    })

    test('an invalid setup is flagged by validateSetup before createState is used', () => {
      const broken = { ...fixture.setup(), players: [] }
      expect(pack.validateSetup(broken, pack.defaultConfig()).length).toBeGreaterThan(0)
    })

    test('applyMove is pure: a deep-frozen input is not mutated and the result is a new object', () => {
      const state = start(pack)
      const before = clone(omitEnv(state))
      const frozen = deepFreeze(state)
      const move = fixture.legal(frozen)
      expect(pack.validateMove(frozen, move)).toEqual({ ok: true })
      const outcome = pack.applyMove(frozen, move)
      expect(outcome.ok).toBe(true)
      if (!outcome.ok) return
      expect(outcome.state).not.toBe(frozen)
      expect(omitEnv(frozen)).toEqual(before)
      expect(outcome.state.turn).toBeGreaterThan(frozen.turn)
      expect(outcome.events.length).toBeGreaterThan(0)
      expect(typeof outcome.score).toBe('number')
      // The input still works as a start state afterwards.
      const again = pack.applyMove(frozen, move)
      expect(again.ok && omitEnv(again.state as State)).toEqual(omitEnv(outcome.state as State))
    })

    test('illegal moves return { ok: false } and never throw or change the state', () => {
      const state = deepFreeze(start(pack))
      const before = clone(omitEnv(state))
      for (const move of [...fixture.illegal(state), ...GARBAGE]) {
        expect(() => pack.validateMove(state, move as never)).not.toThrow()
        expect(() => pack.scoreMove(state, move as never)).not.toThrow()
        expect(() => pack.applyMove(state, move as never)).not.toThrow()
      }
      for (const move of fixture.illegal(state)) {
        const outcome = pack.applyMove(state, move as never)
        expect(outcome.ok).toBe(false)
        if (!outcome.ok) {
          expect(outcome.error.code.length).toBeGreaterThan(0)
          expect(outcome.error.message.length).toBeGreaterThan(0)
        }
        expect(pack.validateMove(state, move as never).ok).toBe(false)
      }
      for (const move of GARBAGE) {
        expect(pack.applyMove(state, move as never).ok).toBe(false)
      }
      expect(omitEnv(state)).toEqual(before)
    })

    test('moves after the end are rejected', () => {
      const done = fixture.finish(pack, start(pack))
      expect(done.status).toBe('finished')
      expect(pack.isFinished(done)).toBe(true)
      expect(done.winners.length).toBeGreaterThan(0)
      const outcome = pack.applyMove(done, fixture.legal(start(pack)) as never)
      expect(outcome.ok).toBe(false)
      expect(pack.legalMoveKinds(done)).toEqual([])
    })

    test('serialize → JSON → deserialize is deep-equal, mid-game and finished', () => {
      const fresh = start(pack)
      const played = pack.applyMove(fresh, fixture.legal(fresh) as never)
      expect(played.ok).toBe(true)
      if (!played.ok) return
      for (const state of [fresh, played.state as State, fixture.finish(pack, fresh)]) {
        const json = JSON.parse(JSON.stringify(pack.serialize(state)))
        const restored = pack.deserialize(json, envFor())
        expect(restored.ok).toBe(true)
        if (!restored.ok) return
        expect(omitEnv(restored.value as State)).toEqual(omitEnv(state))
        // Serializing the restored session gives the same JSON again.
        expect(JSON.parse(JSON.stringify(pack.serialize(restored.value)))).toEqual(json)
      }
    })

    test('a restored session keeps playing exactly like the original', () => {
      const fresh = start(pack)
      const move = fixture.legal(fresh) as never
      const direct = pack.applyMove(fresh, move)
      const restored = pack.deserialize(JSON.parse(JSON.stringify(pack.serialize(fresh))), envFor())
      expect(direct.ok && restored.ok).toBe(true)
      if (!direct.ok || !restored.ok) return
      const viaRestore = pack.applyMove(restored.value, move)
      expect(viaRestore.ok).toBe(true)
      if (!viaRestore.ok) return
      expect(viaRestore.score).toBe(direct.score)
      expect(pack.serialize(viaRestore.state)).toEqual(pack.serialize(direct.state))
    })

    test('deserialize rejects bad data with { ok: false } and never throws', () => {
      const good = JSON.parse(JSON.stringify(pack.serialize(start(pack)))) as Record<string, unknown>
      const bad: unknown[] = [
        null,
        undefined,
        42,
        'text',
        [],
        {},
        { ...good, packVersion: 999 },
        { ...good, setup: null },
        { ...good, setup: { ...(good.setup as object), players: 'nope' } },
        { ...good, pack: null },
      ]
      for (const input of bad) {
        expect(() => pack.deserialize(input, envFor())).not.toThrow()
        expect(pack.deserialize(input, envFor()).ok).toBe(false)
      }
    })

    test('the same seed gives the same session and the same moves; no hidden randomness', () => {
      const a = start(pack, 5)
      const b = start(pack, 5)
      expect(pack.serialize(a)).toEqual(pack.serialize(b))
      const move = fixture.legal(a) as never
      const ra = pack.applyMove(a, move)
      const rb = pack.applyMove(b, move)
      expect(ra.ok && rb.ok).toBe(true)
      if (!ra.ok || !rb.ok) return
      expect(pack.serialize(ra.state)).toEqual(pack.serialize(rb.state))
      expect(ra.score).toBe(rb.score)
    })

    test('different seeds change shuffled packs (racks) and leave deterministic ones alone', () => {
      const a = pack.serialize(start(pack, 1))
      const b = pack.serialize(start(pack, 2))
      if (pack.capabilities.features.rack) expect(a).not.toEqual(b)
      else expect(a).toEqual(b)
    })
  })
}
