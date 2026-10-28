import { describe, expect, test } from 'bun:test'
import {
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  createGame,
  createSeededRandom,
  createStubDictionary,
  exchangeTiles,
  fromSessionSnapshot,
  getRulePack,
  lexcraftPack,
  listRulePacks,
  PACK_IDS,
  passTurn,
  placeMove,
  toSessionSnapshot,
  type GameState,
  type LexcraftMove,
  type LexcraftSession,
  type PackEnv,
  type SessionSetup,
} from '@/core'
import { across } from './helpers'
import { fingerprintOf, goldenBoard, playGolden, type GoldenDriver } from './golden-script'

const SEED = 2026

function setupFor(players = 2, board = goldenBoard()): SessionSetup {
  return {
    pack: 'lexcraft',
    players: Array.from({ length: players }, (_, i) => ({ name: i === 0 ? 'A' : 'B' })),
    languages: ['en'],
    board,
    config: {},
  }
}

function envFor(seed = SEED): PackEnv {
  return { dictionary: createStubDictionary(), cellTypes: createDefaultCellTypeRegistry(), random: createSeededRandom(seed) }
}

/** Recorded from the pre-refactor engine (`placeMove` / `exchangeTiles` / `passTurn`) with seed 2026. */
const GOLDEN: readonly string[] = [
  "p0 first play -> ok 5 | cur=1 in-progress w=[] s=[5,0] r0=HRONGAT r1=EOSEEAL bag=87:TENC L=6,7=R 7,7=T 8,7=T",
  "p1 not in line -> err not-in-line | cur=1 in-progress w=[] s=[5,0] r0=HRONGAT r1=EOSEEAL bag=87:TENC L=6,7=R 7,7=T 8,7=T",
  "p1 cross play -> ok 4 | cur=0 in-progress w=[] s=[5,4] r0=HRONGAT r1=SEEALNC bag=85:HATE L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O",
  "p0 exchange 2 -> ok | cur=1 in-progress w=[] s=[5,4] r0=ONGATTE r1=SEEALNC bag=85:HIUL L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O",
  "p1 exchange nothing -> err no-tiles | cur=1 in-progress w=[] s=[5,4] r0=ONGATTE r1=SEEALNC bag=85:HIUL L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O",
  "p1 pass -> ok | cur=0 in-progress w=[] s=[5,4] r0=ONGATTE r1=SEEALNC bag=85:HIUL L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O",
  "p0 pass ends the game -> ok | cur=0 finished w=[0] s=[5,4] r0=ONGATTE r1=SEEALNC bag=85:HIUL L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O",
  "p1 play after end -> err game-over | cur=0 finished w=[0] s=[5,4] r0=ONGATTE r1=SEEALNC bag=85:HIUL L=6,7=R 7,7=T 8,7=T 8,8=E 8,9=O"
]

function legacyDriver(): GoldenDriver {
  let g: GameState = createGame(
    { players: [{ name: 'A' }, { name: 'B' }], languages: ['en'], board: goldenBoard() },
    { dictionary: createStubDictionary(), random: createSeededRandom(SEED) },
  )
  const apply = (r: { ok: boolean; state?: GameState; score?: number; error?: { code: string } }) => {
    if (!r.ok) return `err ${r.error?.code}`
    g = r.state as GameState
    return r.score !== undefined ? `ok ${r.score}` : 'ok'
  }
  return {
    rack: () => g.racks[g.currentPlayerIndex] as string[],
    place: (p) => apply(placeMove(g, p)),
    exchange: (l) => apply(exchangeTiles(g, l)),
    pass: () => apply(passTurn(g)),
    fingerprint: () =>
      fingerprintOf({
        current: g.currentPlayerIndex, status: g.status, winners: g.winners,
        scores: g.players.map((p) => p.score), racks: g.racks, bag: g.bag, letters: g.letters, width: g.board.width,
      }),
  }
}

function packDriver(): GoldenDriver {
  let s: LexcraftSession = lexcraftPack.createState(setupFor(), envFor())
  const apply = (move: LexcraftMove) => {
    const r = lexcraftPack.applyMove(s, move)
    if (!r.ok) return `err ${r.error.code}`
    s = r.state
    return move.kind === 'place' ? `ok ${r.score}` : 'ok'
  }
  return {
    rack: () => s.pack.racks[s.currentPlayerIndex] as string[],
    place: (placements) => apply({ kind: 'place', placements }),
    exchange: (letters) => apply({ kind: 'exchange', letters }),
    pass: () => apply({ kind: 'pass' }),
    fingerprint: () =>
      fingerprintOf({
        current: s.currentPlayerIndex, status: s.status, winners: s.winners,
        scores: s.players.map((p) => p.score), racks: s.pack.racks, bag: s.pack.bag, letters: s.pack.letters, width: s.setup.board.width,
      }),
  }
}

describe('golden: RulePack.applyMove vs the legacy engine', () => {
  test('the legacy engine still reproduces the pre-refactor recording', () => {
    expect(playGolden(legacyDriver())).toEqual([...GOLDEN])
  })

  test('the Lexcraft pack plays the same game with the same states and scores', () => {
    expect(playGolden(packDriver())).toEqual([...GOLDEN])
  })
})

describe('lexcraft pack contract', () => {
  test('is registered first and the registry covers every pack id', () => {
    expect(getRulePack('lexcraft')).toBe(lexcraftPack)
    expect(listRulePacks().map((pack) => pack.id)).toEqual([...PACK_IDS])
  })

  test('createState matches createGame for the same seed', () => {
    const s = lexcraftPack.createState(setupFor(), envFor())
    const g = createGame(
      { players: [{ name: 'A' }, { name: 'B' }], languages: ['en'], board: goldenBoard() },
      { dictionary: createStubDictionary(), random: createSeededRandom(SEED) },
    )
    expect(s.pack.racks).toEqual(g.racks)
    expect(s.pack.bag).toEqual(g.bag)
    expect(s.turn).toBe(0)
    expect(s.status).toBe('in-progress')
  })

  test('applyMove is immutable, bumps the turn counter and emits events', () => {
    const s = lexcraftPack.createState(setupFor(), envFor())
    const before = JSON.stringify(lexcraftPack.serialize(s))
    const rack = s.pack.racks[0] as string[]
    const r = lexcraftPack.applyMove(s, { kind: 'place', placements: across(6, 7, rack.slice(0, 3).join('')) })
    expect(JSON.stringify(lexcraftPack.serialize(s))).toBe(before)
    if (!r.ok) throw new Error(r.error.message)
    expect(r.state.turn).toBe(1)
    expect(r.events.map((e) => e.type)).toEqual(['placed', 'scored'])
    expect(r.state).not.toBe(s)

    const passed = lexcraftPack.applyMove(r.state, { kind: 'pass' })
    if (!passed.ok) throw new Error(passed.error.message)
    expect(passed.state.turn).toBe(2)
    expect(passed.events).toEqual([{ type: 'passed', player: 1 }])
  })

  test('illegal moves return an error and never throw; validateMove agrees', () => {
    const s = lexcraftPack.createState(setupFor(), envFor())
    const bad: LexcraftMove = { kind: 'place', placements: across(0, 1, 'AB') }
    const r = lexcraftPack.applyMove(s, bad)
    expect(r).toMatchObject({ ok: false, error: { code: expect.any(String), message: expect.any(String) } })
    expect(lexcraftPack.validateMove(s, bad)).toMatchObject({ ok: false })
    expect(lexcraftPack.validateMove(s, { kind: 'pass' })).toEqual({ ok: true })
    expect(lexcraftPack.applyMove(s, { kind: 'exchange', letters: [] })).toMatchObject({ ok: false, error: { code: 'no-tiles' } })
  })

  test('scoreMove previews exactly what applyMove scores', () => {
    const s = lexcraftPack.createState(setupFor(), envFor())
    const rack = s.pack.racks[0] as string[]
    const move: LexcraftMove = { kind: 'place', placements: across(6, 7, rack.slice(0, 3).join('')) }
    const preview = lexcraftPack.scoreMove(s, move)
    const r = lexcraftPack.applyMove(s, move)
    if (!r.ok || !preview) throw new Error('expected a legal, scored move')
    expect(preview.total).toBe(r.score)
    expect(preview.bonuses).toEqual([])
    expect(lexcraftPack.scoreMove(s, { kind: 'pass' })).toBeNull()
    expect(lexcraftPack.scoreMove(s, { kind: 'place', placements: across(0, 1, 'AB') })).toBeNull()
  })

  test('legalMoveKinds follows the bag and the end of the game', () => {
    const s = lexcraftPack.createState(setupFor(1), envFor())
    expect(lexcraftPack.legalMoveKinds(s)).toEqual(['place', 'exchange', 'pass'])
    expect(lexcraftPack.legalMoveKinds({ ...s, pack: { ...s.pack, bag: [] } })).toEqual(['place', 'pass'])
    const done = lexcraftPack.applyMove(s, { kind: 'pass' })
    if (!done.ok) throw new Error(done.error.message)
    expect(done.state.status).toBe('finished')
    expect(done.events.at(-1)).toEqual({ type: 'finished', winners: [0] })
    expect(lexcraftPack.isFinished(done.state)).toBe(true)
    expect(lexcraftPack.legalMoveKinds(done.state)).toEqual([])
  })

  test('validateSetup and parseConfig', () => {
    expect(lexcraftPack.validateSetup(setupFor(), {})).toEqual([])
    const noStart = { ...setupFor(), board: { ...createDefaultBoard(), cells: createDefaultBoard().cells.map(() => 'plain') } }
    expect(lexcraftPack.validateSetup(noStart, {}).join(' ')).toMatch(/start/)
    expect(lexcraftPack.validateSetup({ ...setupFor(), players: [] }, {})).not.toEqual([])
    expect(lexcraftPack.validateSetup({ ...setupFor(), pack: 'crossword' }, {}).join(' ')).toMatch(/lexcraft/)
    expect(lexcraftPack.parseConfig({})).toEqual({ ok: true, value: {} })
    expect(lexcraftPack.parseConfig(undefined)).toEqual({ ok: true, value: {} })
    expect(lexcraftPack.parseConfig({ bag: 1 }).ok).toBe(false)
    expect(lexcraftPack.dictionaryNeeds({}, setupFor())).toEqual({ mode: 'validate-words', languages: ['en'] })
  })
})

describe('session snapshot v1 (lexcraft)', () => {
  function played(): LexcraftSession {
    let s = lexcraftPack.createState(setupFor(), envFor())
    const rack = s.pack.racks[0] as string[]
    for (const move of [
      { kind: 'place', placements: across(6, 7, rack.slice(0, 3).join('')) },
      { kind: 'pass' },
    ] satisfies LexcraftMove[]) {
      const r = lexcraftPack.applyMove(s, move)
      if (!r.ok) throw new Error(r.error.message)
      s = r.state
    }
    return s
  }

  test('serialize -> JSON -> deserialize returns a deep-equal state', () => {
    const env = envFor()
    const s = { ...played(), pack: { ...played().pack, env } }
    const json = JSON.parse(JSON.stringify(lexcraftPack.serialize(s)))
    const back = lexcraftPack.deserialize(json, env)
    if (!back.ok) throw new Error(back.error)
    expect(back.value).toEqual(s)
    // The board letters are tiles in the shared schema.
    expect(json.state.letters.find((t: unknown) => t !== null)).toEqual({ letter: expect.any(String) })
    // The restored game keeps playing.
    expect(lexcraftPack.applyMove(back.value, { kind: 'pass' }).ok).toBe(true)
  })

  test('the generic snapshot wraps the pack output and restores through the registry', () => {
    const env = envFor()
    const s = { ...played(), pack: { ...played().pack, env } }
    const snapshot = JSON.parse(JSON.stringify(toSessionSnapshot(s)))
    expect(snapshot).toMatchObject({ format: 'lexcraft.session', version: 1, pack: 'lexcraft' })
    const back = fromSessionSnapshot(snapshot, env)
    if (!back.ok) throw new Error(back.error)
    expect(back.value.pack.id).toBe('lexcraft')
    expect(back.value.state).toEqual(s)
  })

  test('an unknown pack, a wrong pack and damaged state are rejected, never thrown', () => {
    const env = envFor()
    const s = played()
    const snapshot = JSON.parse(JSON.stringify(toSessionSnapshot(s)))
    const bad = (value: unknown) => expect(fromSessionSnapshot(value, env).ok).toBe(false)
    bad({ ...snapshot, pack: 'chess' })
    bad({ ...snapshot, pack: 'crossword' })
    bad({ ...snapshot, version: 2 })
    bad({ ...snapshot, state: { ...snapshot.state, packVersion: 99 } })
    bad({ ...snapshot, state: { ...snapshot.state, pack: 'crossword' } })
    bad({ ...snapshot, state: { ...snapshot.state, currentPlayerIndex: 5 } })
    bad({ ...snapshot, state: { ...snapshot.state, players: [] } })
    bad({ ...snapshot, state: { ...snapshot.state, state: { ...snapshot.state.state, letters: [] } } })
    bad({ ...snapshot, state: { ...snapshot.state, state: { ...snapshot.state.state, racks: [[]] } } })
    bad({ ...snapshot, state: { ...snapshot.state, state: { ...snapshot.state.state, bag: [1] } } })
    bad({ ...snapshot, state: { ...snapshot.state, state: { ...snapshot.state.state, passStreak: -1 } } })
    bad({ ...snapshot, state: { ...snapshot.state, setup: { ...snapshot.state.setup, languages: ['fr'] } } })
    bad(null)
    bad('{')
  })
})

describe('stub packs', () => {
  test('crossword and scrabble-like are registered but cannot start a game yet', () => {
    for (const id of ['crossword', 'scrabble-like'] as const) {
      const pack = getRulePack(id)
      if (pack.version > 0) continue // implemented by its unit (stubs are version 0)
      expect(pack.id).toBe(id)
      expect(pack.validateSetup({ ...setupFor(), pack: id }, pack.defaultConfig()).join(' ')).toMatch(/not implemented/)
      expect(pack.legalMoveKinds({} as never)).toEqual([])
      expect(pack.deserialize({}, envFor()).ok).toBe(false)
      expect(pack.applyMove({} as never, {})).toMatchObject({ ok: false, error: { code: 'not-implemented' } })
    }
  })
})
