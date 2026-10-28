import { describe, expect, test } from 'bun:test'
import {
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  crosswordBoardFile,
  crosswordPack,
  crosswordPuzzleBoard,
  crosswordSetupFromBoardFile,
  fromSessionSnapshot,
  getCrosswordSample,
  getRulePack,
  parseBoardFile,
  revealedCount,
  serializeBoardFile,
  setCell,
  toSessionSnapshot,
  type CrosswordMove,
  type CrosswordSession,
  type PackEnv,
  type SessionSetup,
} from '@/core'

const env = (): PackEnv => ({
  dictionary: createStubDictionary(),
  cellTypes: createDefaultCellTypeRegistry(),
  random: createSeededRandom(1),
})

const sampleSetup = (id = 'mini-en-1'): SessionSetup => ({
  pack: 'crossword',
  players: [{ name: 'Solo' }],
  languages: ['en'],
  // /play hands the pack a default board; the puzzle supplies the real one.
  board: { width: 15, height: 15, cells: Array.from({ length: 225 }, () => 'plain') },
  config: {},
  data: { puzzle: id },
})

const start = (id?: string): CrosswordSession => crosswordPack.createState(sampleSetup(id), env())

const set = (x: number, y: number, letter: string | null): CrosswordMove => ({ kind: 'set-letter', x, y, letter })

function play(state: CrosswordSession, ...moves: CrosswordMove[]): CrosswordSession {
  return moves.reduce((current, move) => {
    const outcome = crosswordPack.applyMove(current, move)
    if (!outcome.ok) throw new Error(`${move.kind} failed: ${outcome.error.message}`)
    return outcome.state
  }, state)
}

const errorCode = (state: CrosswordSession, move: CrosswordMove) => {
  const outcome = crosswordPack.applyMove(state, move)
  return outcome.ok ? 'ok' : outcome.error.code
}

/** Every white cell of the en sample in row-major order with its answer. */
const SOLUTION = [...getCrosswordSample('mini-en-1')!.puzzle.solution]
const solveMoves = (): CrosswordMove[] =>
  SOLUTION.flatMap((char, index) => (char === '.' ? [] : [set(index % 5, Math.floor(index / 5), char)]))

describe('crossword setup', () => {
  test('a sample id gives the puzzle board, language and a solo session', () => {
    const state = start()
    expect(state.setup.board).toEqual(crosswordPuzzleBoard(getCrosswordSample('mini-en-1')!.puzzle))
    expect(state.setup.languages).toEqual(['en'])
    expect(state.players).toEqual([{ id: 0, name: 'Solo', score: 0 }])
    expect(state.status).toBe('in-progress')
    expect(state.winners).toEqual([])
    expect(crosswordPack.turnFlow).toBe('free')
    expect(crosswordPack.dictionaryNeeds({}, sampleSetup())).toEqual({ mode: 'none', languages: ['en'] })
  })

  test('validateSetup explains an unknown puzzle, a missing puzzle and extra players', () => {
    expect(crosswordPack.validateSetup(sampleSetup('nope'), {})[0]).toContain('Unknown puzzle "nope"')
    expect(crosswordPack.validateSetup({ ...sampleSetup(), data: undefined }, {})[0]).toContain('No puzzle chosen')
    const two = { ...sampleSetup(), players: [{ name: 'A' }, { name: 'B' }] }
    expect(crosswordPack.validateSetup(two, {})).toContain('Crossword is a solo game: it needs exactly 1 player')
    expect(crosswordPack.validateSetup(sampleSetup('mini-vi-1'), {})).toEqual([])
    expect(() => crosswordPack.createState(sampleSetup('nope'), env())).toThrow()
  })

  test('an inline puzzle must match its board', () => {
    const puzzle = getCrosswordSample('mini-en-1')!.puzzle
    const good = { ...sampleSetup(), board: crosswordPuzzleBoard(puzzle), data: { puzzle } }
    expect(crosswordPack.validateSetup(good, {})).toEqual([])
    const bad = { ...good, board: { ...good.board, cells: good.board.cells.map(() => 'plain') } }
    expect(crosswordPack.validateSetup(bad, {})[0]).toContain('black cell')
    const extraBlack = { ...good, board: setCell(good.board, 0, 0, 'blocked') }
    expect(crosswordPack.validateSetup(extraBlack, {})[0]).toContain('The board has a black or special cell at row 1, column 1')
  })

  test('the registry resolves the pack and it no longer says not implemented', () => {
    expect(getRulePack('crossword')).toBe(crosswordPack)
    expect(crosswordPack.capabilities.boardPresets.map((preset) => preset.id)).toEqual(['mini-en-1', 'mini-vi-1'])
    expect(crosswordPack.capabilities.players).toEqual({ min: 1, max: 1 })
  })
})

describe('set-letter', () => {
  test('writes, replaces and clears a letter, always as uppercase', () => {
    let state = play(start(), set(0, 0, 'c'))
    expect(state.pack.entries[0]).toBe('C')
    state = play(state, set(0, 0, 'X'))
    expect(state.pack.entries[0]).toBe('X')
    state = play(state, set(0, 0, null))
    expect(state.pack.entries[0]).toBeNull()
    expect(state.turn).toBe(3)
  })

  test('black cells, out-of-bounds cells and bad letters are rejected', () => {
    const state = start()
    expect(errorCode(state, set(1, 1, 'A'))).toBe('black-cell')
    expect(errorCode(state, set(5, 0, 'A'))).toBe('out-of-bounds')
    expect(errorCode(state, set(-1, 0, 'A'))).toBe('out-of-bounds')
    expect(errorCode(state, set(0, 0, '4'))).toBe('bad-letter')
    expect(errorCode(state, set(0, 0, 'Đ'))).toBe('bad-letter')
    expect(errorCode(state, set(0, 0, 'AB'))).toBe('bad-letter')
    expect(errorCode(state, set(0.5, 0, 'A'))).toBe('out-of-bounds')
  })

  test('a revealed cell cannot be changed or cleared', () => {
    const state = play(start(), { kind: 'reveal', scope: 'cell', x: 0, y: 0 })
    expect(state.pack.entries[0]).toBe('C')
    expect(errorCode(state, set(0, 0, 'Z'))).toBe('revealed-cell')
    expect(errorCode(state, set(0, 0, null))).toBe('revealed-cell')
  })

  test('editing a checked cell clears its mark, other marks stay', () => {
    let state = play(start(), set(0, 0, 'C'), set(1, 0, 'Z'), { kind: 'check', scope: 'grid' })
    expect(state.pack.marks[0]).toBe('ok')
    expect(state.pack.marks[1]).toBe('wrong')
    state = play(state, set(1, 0, 'R'))
    expect(state.pack.marks[1]).toBeNull()
    expect(state.pack.marks[0]).toBe('ok')
  })

  test('vi accepts toneless vi letters only', () => {
    const state = start('mini-vi-1')
    expect(play(state, set(4, 1, 'ư')).pack.entries[4 + 5]).toBe('Ư')
    expect(errorCode(state, set(4, 1, 'Q'))).toBe('ok')
    expect(errorCode(state, set(4, 1, 'W'))).toBe('bad-letter')
    expect(errorCode(state, set(4, 1, 'Ữ'))).toBe('bad-letter')
  })
})

describe('check', () => {
  test('marks only the filled cells in scope', () => {
    const state = play(start(), set(0, 0, 'C'), set(1, 0, 'Q'), { kind: 'check', scope: 'entry', x: 0, y: 0, dir: 'across' })
    expect(state.pack.marks.slice(0, 5)).toEqual(['ok', 'wrong', null, null, null])
    // Cells outside the entry and empty cells stay unmarked.
    expect(state.pack.marks.slice(5).every((mark) => mark === null)).toBe(true)
    expect(state.pack.checksUsed).toBe(1)
  })

  test('cell scope marks one cell, grid scope marks every filled cell', () => {
    let state = play(start(), set(0, 0, 'C'), set(0, 1, 'X'), set(4, 4, 'R'))
    state = play(state, { kind: 'check', scope: 'cell', x: 0, y: 1 })
    expect(state.pack.marks[5]).toBe('wrong')
    expect(state.pack.marks[0]).toBeNull()
    state = play(state, { kind: 'check', scope: 'grid' })
    expect(state.pack.marks[0]).toBe('ok')
    expect(state.pack.marks[24]).toBe('ok')
    expect(state.pack.marks.filter((mark) => mark !== null)).toHaveLength(3)
    expect(state.pack.checksUsed).toBe(2)
  })

  test('the event reports how many cells were wrong', () => {
    const state = play(start(), set(0, 0, 'C'), set(1, 0, 'Q'), set(2, 0, 'Z'))
    const outcome = crosswordPack.applyMove(state, { kind: 'check', scope: 'grid' })
    expect(outcome.ok && outcome.events).toEqual([{ type: 'checked', scope: 'grid', wrong: 2 }])
  })

  test('an empty scope is refused without costing a check', () => {
    const state = start()
    expect(errorCode(state, { kind: 'check', scope: 'grid' })).toBe('nothing-to-check')
    expect(errorCode(state, { kind: 'check', scope: 'cell', x: 0, y: 0 })).toBe('nothing-to-check')
    expect(errorCode(state, { kind: 'check', scope: 'cell', x: 1, y: 1 })).toBe('black-cell')
    expect(errorCode(state, { kind: 'check', scope: 'entry', x: 0, y: 0 })).toBe('missing-direction')
    expect(errorCode(play(state, set(1, 0, 'R')), { kind: 'check', scope: 'entry', x: 1, y: 0, dir: 'down' })).toBe('no-entry')
    expect(state.pack.checksUsed).toBe(0)
  })

  test('a wrong full grid is checked but not finished', () => {
    const wrong = play(start(), ...solveMoves().map((move) => (move.kind === 'set-letter' && move.x === 0 && move.y === 0 ? set(0, 0, 'Z') : move)))
    expect(wrong.status).toBe('in-progress')
    const checked = play(wrong, { kind: 'check', scope: 'grid' })
    expect(checked.pack.marks[0]).toBe('wrong')
    expect(checked.status).toBe('in-progress')
  })
})

describe('reveal', () => {
  test('a cell reveal fills it from the solution and locks it', () => {
    const state = play(start(), set(2, 0, 'Z'), { kind: 'reveal', scope: 'cell', x: 2, y: 0 })
    expect(state.pack.entries[2]).toBe('A')
    expect(state.pack.revealed[2]).toBe(true)
    expect(state.pack.marks[2]).toBeNull()
    expect(revealedCount(state.pack)).toBe(1)
  })

  test('an entry reveal fills the whole word and counts every cell', () => {
    const state = play(start(), { kind: 'reveal', scope: 'entry', x: 0, y: 2, dir: 'across' })
    expect(state.pack.entries.slice(10, 15)).toEqual([...'ALONG'])
    expect(revealedCount(state.pack)).toBe(5)
    expect(errorCode(state, { kind: 'reveal', scope: 'entry', x: 0, y: 2, dir: 'across' })).toBe('already-revealed')
  })

  test('crossing an already revealed cell only reveals the rest', () => {
    const state = play(
      start(),
      { kind: 'reveal', scope: 'entry', x: 0, y: 0, dir: 'across' },
      { kind: 'reveal', scope: 'entry', x: 0, y: 0, dir: 'down' },
    )
    expect(revealedCount(state.pack)).toBe(9)
  })

  test('revealing the last cells solves the puzzle', () => {
    const state = play(
      start(),
      { kind: 'reveal', scope: 'entry', x: 0, y: 0, dir: 'across' },
      { kind: 'reveal', scope: 'entry', x: 0, y: 2, dir: 'across' },
      { kind: 'reveal', scope: 'entry', x: 0, y: 4, dir: 'across' },
      { kind: 'reveal', scope: 'entry', x: 0, y: 0, dir: 'down' },
      { kind: 'reveal', scope: 'entry', x: 2, y: 0, dir: 'down' },
      { kind: 'reveal', scope: 'entry', x: 4, y: 0, dir: 'down' },
    )
    expect(state.status).toBe('finished')
    expect(revealedCount(state.pack)).toBe(21)
  })
})

describe('finishing', () => {
  test('completing the grid correctly finishes the game and locks the session', () => {
    const state = play(start(), ...solveMoves())
    expect(state.status).toBe('finished')
    expect(state.winners).toEqual([0])
    expect(crosswordPack.isFinished(state)).toBe(true)
    expect(crosswordPack.legalMoveKinds(state)).toEqual([])
    expect(errorCode(state, set(0, 0, 'Z'))).toBe('finished')
    expect(errorCode(state, { kind: 'check', scope: 'grid' })).toBe('finished')
    expect(errorCode(state, { kind: 'reveal', scope: 'cell', x: 0, y: 0 })).toBe('finished')
  })

  test('the last correct letter emits finished, earlier letters do not', () => {
    const moves = solveMoves()
    const almost = play(start(), ...moves.slice(0, -1))
    expect(almost.status).toBe('in-progress')
    const last = crosswordPack.applyMove(almost, moves.at(-1)!)
    expect(last.ok && last.events.map((event) => event.type)).toEqual(['letter-set', 'finished'])
    expect(last.ok && last.score).toBe(0)
  })

  test('the vi sample can be solved too', () => {
    const solution = getCrosswordSample('mini-vi-1')!.puzzle.solution
    const moves = [...solution].flatMap((char, index) => (char === '.' ? [] : [set(index % 5, Math.floor(index / 5), char)]))
    expect(play(start('mini-vi-1'), ...moves).status).toBe('finished')
  })

  test('legalMoveKinds while playing and scoreMove is always null', () => {
    const state = start()
    expect(crosswordPack.legalMoveKinds(state)).toEqual(['set-letter', 'check', 'reveal'])
    expect(crosswordPack.scoreMove(state, set(0, 0, 'C'))).toBeNull()
  })
})

describe('purity and persistence', () => {
  test('applyMove never mutates its input and validateMove does not change state', () => {
    const state = play(start(), set(0, 0, 'C'))
    const before = JSON.stringify(crosswordPack.serialize(state))
    crosswordPack.applyMove(state, { kind: 'reveal', scope: 'entry', x: 0, y: 0, dir: 'across' })
    crosswordPack.applyMove(state, set(9, 9, 'A'))
    expect(crosswordPack.validateMove(state, set(2, 0, 'A'))).toEqual({ ok: true })
    expect(crosswordPack.validateMove(state, set(1, 1, 'A')).ok).toBe(false)
    expect(JSON.stringify(crosswordPack.serialize(state))).toBe(before)
  })

  test('the same move list from the same setup gives equal states', () => {
    const moves: CrosswordMove[] = [
      set(0, 0, 'C'),
      set(1, 0, 'Q'),
      { kind: 'check', scope: 'entry', x: 0, y: 0, dir: 'across' },
      { kind: 'reveal', scope: 'cell', x: 4, y: 4 },
    ]
    const a = play(start(), ...moves)
    const b = play(start(), ...moves)
    // `pack.env` holds functions (a fresh random per env), so compare the saved form and the data fields.
    expect(crosswordPack.serialize(a)).toEqual(crosswordPack.serialize(b))
    expect({ ...a, pack: { ...a.pack, env: null } }).toEqual({ ...b, pack: { ...b.pack, env: null } })
  })

  test('serialize then deserialize returns an equal state (in progress and finished)', () => {
    const midgame = play(start(), set(0, 0, 'C'), set(1, 0, 'Q'), { kind: 'check', scope: 'grid' }, { kind: 'reveal', scope: 'cell', x: 4, y: 4 })
    for (const state of [start(), midgame, play(start(), ...solveMoves()), start('mini-vi-1')]) {
      const json = JSON.parse(JSON.stringify(crosswordPack.serialize(state)))
      const restored = crosswordPack.deserialize(json, env())
      expect(restored.ok).toBe(true)
      if (restored.ok) expect(restored.value).toEqual({ ...state, pack: { ...state.pack, env: restored.value.pack.env } })
    }
  })

  test('the saved game does not store the derived puzzle tables or the env', () => {
    const json = JSON.stringify(crosswordPack.serialize(start()))
    expect(json).not.toContain('acrossAt')
    expect(json).not.toContain('dictionary')
    expect(json).toContain('"entries"')
  })

  test('session snapshot v1 round-trips through the registry', () => {
    const state = play(start(), set(0, 0, 'C'))
    const snapshot = toSessionSnapshot(state)
    expect(snapshot).toMatchObject({ format: 'lexcraft.session', version: 1, pack: 'crossword' })
    const restored = fromSessionSnapshot(JSON.parse(JSON.stringify(snapshot)), env())
    expect(restored.ok && restored.value.state.setup.pack).toBe('crossword')
    expect(restored.ok && (restored.value.state as CrosswordSession).pack.entries[0]).toBe('C')
  })

  test('bad saved data is rejected, never thrown', () => {
    const good = JSON.parse(JSON.stringify(crosswordPack.serialize(play(start(), set(0, 0, 'C')))))
    const bad = (patch: (json: any) => void) => {
      const copy = structuredClone(good)
      patch(copy)
      const result = crosswordPack.deserialize(copy, env())
      expect(result.ok).toBe(false)
    }
    bad((j) => (j.state.entries = j.state.entries.slice(1)))
    bad((j) => (j.state.entries[1] = 'a'))
    bad((j) => (j.state.entries[5 + 1] = 'A'))
    bad((j) => (j.state.marks[0] = 'maybe'))
    bad((j) => (j.state.revealed[1] = true))
    bad((j) => (j.state.checksUsed = -1))
    bad((j) => (j.status = 'finished'))
    bad((j) => (j.packVersion = 99))
    bad((j) => (j.pack = 'lexcraft'))
    bad((j) => (j.setup.data = { puzzle: 'nope' }))
    bad((j) => (j.players = []))
    expect(crosswordPack.deserialize(null, env()).ok).toBe(false)
    expect(crosswordPack.deserialize('x', env()).ok).toBe(false)
  })
})

describe('puzzle files (Board file v2)', () => {
  const puzzle = getCrosswordSample('mini-en-1')!.puzzle

  test('a puzzle round-trips through a v2 board file into a playable setup', () => {
    const text = JSON.stringify(serializeBoardFile(crosswordBoardFile(puzzle)))
    expect(JSON.parse(text)).toMatchObject({ version: 2, pack: 'crossword', width: 5, height: 5 })
    const parsed = parseBoardFile(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const setup = crosswordSetupFromBoardFile(parsed.file)
    expect(setup.ok).toBe(true)
    if (!setup.ok) return
    expect(crosswordPack.validateSetup(setup.value, {})).toEqual([])
    expect(crosswordPack.createState(setup.value, env()).pack.puzzle).toEqual(puzzle)
  })

  test('a mismatched solution gives a clear error', () => {
    const file = crosswordBoardFile(puzzle)
    const wrongLength = { ...file, data: { ...(file.data as object), solution: 'CRANE' } }
    const lengthResult = crosswordSetupFromBoardFile(wrongLength)
    expect(!lengthResult.ok && lengthResult.error).toContain('Solution has 5 characters')
    const flatBoard = { ...file, board: { ...file.board, cells: file.board.cells.map(() => 'plain') } }
    const mismatch = crosswordSetupFromBoardFile(flatBoard)
    expect(!mismatch.ok && mismatch.error).toContain('The solution has a black cell at row 2, column 2 but the board does not')
  })

  test('a file for another mode, or with no puzzle, is refused', () => {
    expect(crosswordSetupFromBoardFile({ ...crosswordBoardFile(puzzle), pack: 'lexcraft' }).ok).toBe(false)
    const none = crosswordSetupFromBoardFile({ ...crosswordBoardFile(puzzle), data: null })
    expect(!none.ok && none.error).toContain('No puzzle chosen')
  })
})
