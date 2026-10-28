import { describe, expect, test } from 'bun:test'
import {
  CROSSWORD_SAMPLES,
  createBoard,
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  crosswordBoardFile,
  crosswordPack,
  crosswordSetupFromBoardFile,
  decodeBoardSharePayload,
  encodeBoardShare,
  fromSessionSnapshot,
  getRulePack,
  listRulePacks,
  lexcraftPack,
  PACK_IDS,
  parseBoardFile,
  parseBoard,
  serializeBoard,
  serializeBoardFile,
  setCell,
  toSessionSnapshot,
  type BoardFile,
  type PackEnv,
  type PackId,
  type SessionEnvelope,
  type SessionSetup,
} from '@/core'

const env = (seed = 3): PackEnv => ({
  dictionary: createStubDictionary(),
  cellTypes: createDefaultCellTypeRegistry(),
  random: createSeededRandom(seed),
})

const omitEnv = (state: SessionEnvelope<{ env: PackEnv }>) => ({ ...state, pack: { ...state.pack, env: undefined } })

const customBoard = () => setCell(setCell(createDefaultBoard(11, 9), 0, 0, 'word-3'), 4, 4, 'letter-3')

describe('v1 boards and links stay Lexcraft', () => {
  test('a v1 board file parses as a lexcraft file and writes back byte-identically', () => {
    const board = customBoard()
    const text = JSON.stringify(serializeBoard(board))
    const parsed = parseBoardFile(text)
    expect(parsed).toEqual({ ok: true, file: { pack: 'lexcraft', board, config: {}, data: null } })
    if (!parsed.ok) return
    expect(JSON.stringify(serializeBoardFile(parsed.file))).toBe(text)
    expect(parseBoard(text)).toEqual({ ok: true, board })
  })

  test('a v1 link (written before the packs existed) decodes as lexcraft and plays', () => {
    const decoded = decodeBoardSharePayload('AQcGxAAAAAAAAAAAQAAAAAAAAA')
    expect(decoded.ok && decoded.pack).toBe('lexcraft')
    if (!decoded.ok) return
    const board = setCell(decoded.board, 3, 3, 'start')
    const setup: SessionSetup = { pack: 'lexcraft', players: [{ name: 'A' }, { name: 'B' }], languages: ['en'], board, config: {} }
    expect(lexcraftPack.validateSetup(setup, lexcraftPack.defaultConfig())).toEqual([])
    expect(lexcraftPack.createState(setup, env()).status).toBe('in-progress')
  })

  test('a lexcraft board is shared as v1 and an editor save stays v1', () => {
    expect(encodeBoardShare(customBoard())).toStartWith('AQ')
    expect(serializeBoardFile({ pack: 'lexcraft', board: customBoard(), config: {}, data: null }).version).toBe(1)
  })
})

describe('v2 board files and links round-trip per pack', () => {
  const board = customBoard()
  const files: Record<PackId, BoardFile> = {
    lexcraft: { pack: 'lexcraft', board, config: {}, data: null },
    'scrabble-like': { pack: 'scrabble-like', board, config: getRulePack('scrabble-like').defaultConfig(), data: null },
    crossword: crosswordBoardFile(CROSSWORD_SAMPLES[0]!.puzzle),
  }

  for (const id of PACK_IDS) {
    test(`${id}: file → JSON text → file is equal, and the link keeps the pack`, () => {
      const file = files[id]
      const text = JSON.stringify(serializeBoardFile(file))
      const parsed = parseBoardFile(text)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) return
      expect(parsed.file.pack).toBe(id)
      expect(parsed.file.board).toEqual(file.board)
      expect(JSON.stringify(serializeBoardFile(parsed.file))).toBe(text)

      const link = decodeBoardSharePayload(encodeBoardShare(file.board, id))
      expect(link).toEqual({ ok: true, board: file.board, pack: id })
    })
  }

  test('a scrabble-like file rebuilds a playable session with its config', () => {
    const file = files['scrabble-like']
    const parsed = parseBoardFile(JSON.stringify(serializeBoardFile(file)))
    if (!parsed.ok) throw new Error(parsed.error)
    const pack = getRulePack('scrabble-like')
    const config = pack.parseConfig(parsed.file.config)
    expect(config.ok).toBe(true)
    const setup: SessionSetup = {
      pack: 'scrabble-like',
      players: [{ name: 'A' }, { name: 'B' }],
      languages: ['en'],
      board: setCell(parsed.file.board, 5, 4, 'start'),
      config: parsed.file.config,
    }
    expect(pack.validateSetup(setup, config.ok ? config.value : pack.defaultConfig())).toEqual([])
    expect(pack.createState(setup, env()).status).toBe('in-progress')
  })

  test('a crossword file rebuilds the same puzzle session, and another pack\'s file is refused', () => {
    const sample = CROSSWORD_SAMPLES[0]!
    const parsed = parseBoardFile(JSON.stringify(serializeBoardFile(files.crossword)))
    if (!parsed.ok) throw new Error(parsed.error)
    const setup = crosswordSetupFromBoardFile(parsed.file)
    expect(setup.ok).toBe(true)
    if (!setup.ok) return
    const state = crosswordPack.createState(setup.value, env())
    expect(state.pack.puzzle.title).toBe(sample.puzzle.title)
    expect(state.pack.solution.join('')).toBe(crosswordPack.createState({ ...setup.value }, env()).pack.solution.join(''))
    expect(crosswordSetupFromBoardFile(files.lexcraft).ok).toBe(false)
  })

  test('a crossword file with a mismatched solution is refused with a message', () => {
    const file = files.crossword
    const broken: BoardFile = { ...file, data: { ...(file.data as object), solution: 'A' } }
    const result = crosswordSetupFromBoardFile(broken)
    expect(result.ok).toBe(false)
  })
})

describe('session snapshots restore for every pack', () => {
  const setups: Record<PackId, SessionSetup> = {
    lexcraft: { pack: 'lexcraft', players: [{ name: 'A' }, { name: 'B' }], languages: ['en'], board: createDefaultBoard(), config: {} },
    'scrabble-like': {
      pack: 'scrabble-like',
      players: [{ name: 'A' }, { name: 'B' }],
      languages: ['en'],
      board: createDefaultBoard(),
      config: {},
    },
    crossword: {
      pack: 'crossword',
      players: [{ name: 'Solo' }],
      languages: ['en'],
      board: createBoard(5, 5),
      config: {},
      data: { puzzle: 'mini-en-1' },
    },
  }

  const firstMove = (id: PackId, state: SessionEnvelope<any>) => {
    if (id === 'crossword') return { kind: 'set-letter', x: 0, y: 0, letter: 'C' }
    const rack = state.pack.racks[state.currentPlayerIndex] as (string | { letter: string; blank?: boolean })[]
    const [a, b] = rack
      .filter((tile) => typeof tile === 'string' || !tile.blank)
      .map((tile) => (typeof tile === 'string' ? tile : tile.letter))
    return { kind: 'place', placements: [{ x: 7, y: 7, letter: a }, { x: 8, y: 7, letter: b }] }
  }

  for (const pack of listRulePacks()) {
    test(`${pack.id}: snapshot v1 → JSON text → restored session equals the original and keeps playing`, () => {
      const fresh = pack.createState(setups[pack.id], env(11))
      const move = firstMove(pack.id, fresh)
      const played = pack.applyMove(fresh, move as never)
      expect(played.ok).toBe(true)
      if (!played.ok) return

      const snapshot = toSessionSnapshot(played.state)
      expect(snapshot).toMatchObject({ format: 'lexcraft.session', version: 1, pack: pack.id })
      const restored = fromSessionSnapshot(JSON.stringify(snapshot), env(11))
      expect(restored.ok).toBe(true)
      if (!restored.ok) return
      expect(restored.value.pack.id).toBe(pack.id)
      expect(omitEnv(restored.value.state as never)).toEqual(omitEnv(played.state as never))
      expect(toSessionSnapshot(restored.value.state)).toEqual(snapshot)

      // A restored session accepts the next legal move kind.
      const kinds = pack.legalMoveKinds(restored.value.state)
      expect(kinds.length).toBeGreaterThan(0)
    })

    test(`${pack.id}: a snapshot of another pack's state is rejected, not thrown`, () => {
      const other = PACK_IDS.find((id) => id !== pack.id)!
      const state = getRulePack(other).createState(setups[other], env())
      const snapshot = { ...toSessionSnapshot(state), pack: pack.id }
      expect(() => fromSessionSnapshot(snapshot, env())).not.toThrow()
      expect(fromSessionSnapshot(snapshot, env()).ok).toBe(false)
    })
  }

  test('unknown pack, wrong format and garbage are rejected', () => {
    const good = toSessionSnapshot(getRulePack('lexcraft').createState(setups.lexcraft, env()))
    for (const input of [null, 7, 'not json', '{}', { ...good, pack: 'chess' }, { ...good, format: 'other' }, { ...good, version: 2 }]) {
      expect(fromSessionSnapshot(input, env()).ok).toBe(false)
    }
  })
})
