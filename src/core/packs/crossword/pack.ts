import type { BoardFile } from '../../board/board-file'
import type { Board } from '../../board/board'
import type { Letter } from '../../tiles'
import { parseEnvelope, serializeEnvelope } from '../../schema/envelope-json'
import type { MoveError, MoveEvent, MoveKind, ScoreBreakdown } from '../../schema/events'
import { errResult, okResult, type Result } from '../../schema/result'
import type { PackEnv, SessionEnvelope, SessionSetup } from '../../schema/session'
import { checkMoveShape, optionalCoord, requiredCoord } from '../move-guard'
import type { HasPackEnv, MoveCheck, MoveOutcome, PackCapabilities, RulePack } from '../types'
import {
  crosswordAlphabet,
  crosswordBoardProblems,
  crosswordPuzzleBoard,
  deriveCrosswordGrid,
  normalizeCrosswordLetter,
  parseCrosswordPuzzle,
  puzzleBlackMask,
  puzzleSolution,
  type CrosswordDirection,
  type CrosswordGrid,
  type CrosswordPuzzle,
  type CrosswordSlot,
} from './puzzle'
import { CROSSWORD_SAMPLES, getCrosswordSample } from './samples'

/** Crossword has nothing configurable yet. */
export type CrosswordConfig = Record<string, never>

export type CrosswordMark = 'ok' | 'wrong'

/** What a move can check or reveal: one cell, the entry through a cell, or (check only) the whole grid. */
export type CrosswordScope = 'cell' | 'entry' | 'grid'

export type CrosswordMove =
  | { readonly kind: 'set-letter'; readonly x: number; readonly y: number; readonly letter: string | null }
  | {
      readonly kind: 'check'
      readonly scope: CrosswordScope
      readonly x?: number
      readonly y?: number
      readonly dir?: CrosswordDirection
    }
  | {
      readonly kind: 'reveal'
      readonly scope: Exclude<CrosswordScope, 'grid'>
      readonly x: number
      readonly y: number
      readonly dir?: CrosswordDirection
    }

/**
 * Crossword pack state. `puzzle`, `grid` and `solution` are derived from the
 * setup and never serialized; `entries`, `marks`, `revealed` and
 * `checksUsed` are the saved game. The selected cell is UI state, not here.
 */
export interface CrosswordPackState extends HasPackEnv {
  readonly puzzle: CrosswordPuzzle
  readonly grid: CrosswordGrid
  /** Row-major solution letters, `null` on black cells. */
  readonly solution: readonly (Letter | null)[]
  /** Row-major letters the player wrote (`null` = empty or black). */
  readonly entries: readonly (Letter | null)[]
  readonly marks: readonly (CrosswordMark | null)[]
  readonly revealed: readonly boolean[]
  readonly checksUsed: number
}

export type CrosswordSession = SessionEnvelope<CrosswordPackState>

export const CROSSWORD_PACK_VERSION = 1

const capabilities: PackCapabilities = {
  label: 'Crossword',
  summary: 'Solve a crossword puzzle on the board, with clues, check and reveal. Solo.',
  players: { min: 1, max: 1 },
  languages: 'puzzle-defined',
  board: 'preset-only',
  boardPresets: CROSSWORD_SAMPLES.map((sample) => ({ id: sample.id, label: sample.label })),
  features: {
    rack: false, bag: false, exchange: false, pass: false,
    clues: true, check: true, reveal: true,
    letterValues: false, blanks: false, handoffScreen: false,
  },
}

const fail = (code: string, message: string): { readonly ok: false; readonly error: MoveError } => ({
  ok: false,
  error: { code, message },
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

interface ResolvedPuzzle {
  readonly puzzle: CrosswordPuzzle
  readonly board: Board
}

/**
 * The puzzle a setup plays. `data.puzzle` is a built-in sample id (the board
 * is then the puzzle's own, whatever `setup.board` is: `/play` passes a
 * default board) or a puzzle object (then `setup.board` must match it).
 */
function resolvePuzzle(setup: SessionSetup): Result<ResolvedPuzzle> {
  const data = setup.data
  const ref = isRecord(data) ? data.puzzle : undefined
  if (typeof ref === 'string') {
    const sample = getCrosswordSample(ref)
    if (sample === undefined) {
      const ids = CROSSWORD_SAMPLES.map((entry) => entry.id).join(', ')
      return errResult(`Unknown puzzle "${ref}". Built-in puzzles: ${ids}`)
    }
    const parsed = parseCrosswordPuzzle(sample.puzzle)
    if (!parsed.ok) return errResult(`Built-in puzzle "${ref}" is invalid: ${parsed.error}`)
    return okResult({ puzzle: parsed.value, board: crosswordPuzzleBoard(parsed.value) })
  }
  if (ref === undefined || ref === null) {
    return errResult(`No puzzle chosen. Pick a built-in puzzle (puzzle=<id>: ${CROSSWORD_SAMPLES.map((s) => s.id).join(', ')}) or open a puzzle file`)
  }
  const parsed = parseCrosswordPuzzle(ref, { width: setup.board.width, height: setup.board.height })
  if (!parsed.ok) return errResult(parsed.error)
  const mismatch = crosswordBoardProblems(parsed.value, setup.board)
  if (mismatch.length > 0) return errResult(mismatch.join('; '))
  return okResult({ puzzle: parsed.value, board: setup.board })
}

/** The setup a session carries: board and language come from the puzzle, the puzzle is inlined (self-contained saves). */
function normalizeSetup(setup: SessionSetup, resolved: ResolvedPuzzle): SessionSetup {
  return { ...setup, board: resolved.board, languages: [resolved.puzzle.language], data: { puzzle: resolved.puzzle } }
}

function freshState(puzzle: CrosswordPuzzle, env: PackEnv): CrosswordPackState {
  const solution = puzzleSolution(puzzle)
  return {
    puzzle,
    grid: deriveCrosswordGrid(puzzle.width, puzzle.height, puzzleBlackMask(puzzle)),
    solution,
    entries: solution.map(() => null),
    marks: solution.map(() => null),
    revealed: solution.map(() => false),
    checksUsed: 0,
    env,
  }
}

const isSolved = (pack: Pick<CrosswordPackState, 'solution' | 'entries'>): boolean =>
  pack.solution.every((letter, index) => letter === null || pack.entries[index] === letter)

/** Entries the player has revealed so far (shown in the result summary). */
export const revealedCount = (pack: Pick<CrosswordPackState, 'revealed'>): number =>
  pack.revealed.filter(Boolean).length

type Located = { readonly ok: true; readonly index: number } | { readonly ok: false; readonly error: MoveError }

function locate(pack: CrosswordPackState, x: unknown, y: unknown): Located {
  const { width, height } = pack.puzzle
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isInteger(x) || !Number.isInteger(y)) {
    return fail('out-of-bounds', 'Pick a cell first')
  }
  if (x < 0 || y < 0 || x >= width || y >= height) return fail('out-of-bounds', 'That cell is outside the grid')
  const index = y * width + x
  if (pack.solution[index] === null) return fail('black-cell', 'That cell is black, there is nothing to write')
  return { ok: true, index }
}

type Scoped = { readonly ok: true; readonly cells: readonly number[] } | { readonly ok: false; readonly error: MoveError }

function scopeCells(
  pack: CrosswordPackState,
  scope: CrosswordScope,
  x: number | undefined,
  y: number | undefined,
  dir: CrosswordDirection | undefined,
): Scoped {
  if (scope === 'grid') {
    return { ok: true, cells: pack.solution.flatMap((letter, index) => (letter === null ? [] : [index])) }
  }
  const at = locate(pack, x, y)
  if (!at.ok) return at
  if (scope === 'cell') return { ok: true, cells: [at.index] }
  if (dir !== 'across' && dir !== 'down') return fail('missing-direction', 'Pick across or down to check or reveal a whole entry')
  const slotIndex = (dir === 'across' ? pack.grid.acrossAt : pack.grid.downAt)[at.index]
  const slot: CrosswordSlot | undefined = slotIndex === null || slotIndex === undefined ? undefined : pack.grid.slots[slotIndex]
  if (slot === undefined) return fail('no-entry', `That cell is not in a ${dir} word`)
  return { ok: true, cells: slot.cells }
}

function replaceAt<T>(list: readonly T[], updates: ReadonlyMap<number, T>): T[] {
  return list.map((value, index) => (updates.has(index) ? (updates.get(index) as T) : value))
}

function finish(s: CrosswordSession, pack: CrosswordPackState, events: MoveEvent[]): MoveOutcome<CrosswordPackState> {
  const solved = isSolved(pack)
  if (solved) events.push({ type: 'finished', winners: [0] })
  return {
    ok: true,
    state: {
      ...s,
      turn: s.turn + 1,
      status: solved ? 'finished' : 'in-progress',
      winners: solved ? [0] : [],
      pack,
    },
    events,
    score: 0,
  }
}

const MOVE_SHAPES = {
  'set-letter': (move: Record<string, unknown>) =>
    requiredCoord(move.x) && requiredCoord(move.y) && (move.letter === null || typeof move.letter === 'string'),
  check: (move: Record<string, unknown>) =>
    typeof move.scope === 'string' && optionalCoord(move.x) && optionalCoord(move.y) && (move.dir === undefined || typeof move.dir === 'string'),
  reveal: (move: Record<string, unknown>) =>
    typeof move.scope === 'string' && requiredCoord(move.x) && requiredCoord(move.y) && (move.dir === undefined || typeof move.dir === 'string'),
}

function applyMove(s: CrosswordSession, move: CrosswordMove): MoveOutcome<CrosswordPackState> {
  const malformed = checkMoveShape(move, MOVE_SHAPES)
  if (malformed) return { ok: false, error: malformed }
  if (s.status === 'finished') return fail('finished', 'This puzzle is already solved')
  const pack = s.pack
  switch (move.kind) {
    case 'set-letter': {
      const at = locate(pack, move.x, move.y)
      if (!at.ok) return at
      if (pack.revealed[at.index]) return fail('revealed-cell', 'That cell was revealed and cannot be changed')
      let letter: Letter | null = null
      if (move.letter !== null) {
        letter = normalizeCrosswordLetter(String(move.letter))
        const alphabet = crosswordAlphabet(pack.puzzle.language) ?? []
        if (!alphabet.includes(letter)) {
          return fail('bad-letter', `"${String(move.letter)}" is not a ${pack.puzzle.language} puzzle letter`)
        }
      }
      return finish(
        s,
        {
          ...pack,
          entries: replaceAt(pack.entries, new Map([[at.index, letter]])),
          // Editing a cell drops its old check result.
          marks: replaceAt(pack.marks, new Map([[at.index, null]])),
        },
        [{ type: 'letter-set', x: move.x, y: move.y, letter }],
      )
    }
    case 'check': {
      const scoped = scopeCells(pack, move.scope, move.x, move.y, move.dir)
      if (!scoped.ok) return scoped
      const filled = scoped.cells.filter((index) => pack.entries[index] !== null)
      if (filled.length === 0) return fail('nothing-to-check', 'Nothing to check yet: fill in a letter first')
      const updates = new Map<number, CrosswordMark>()
      let wrong = 0
      for (const index of filled) {
        const ok = pack.entries[index] === pack.solution[index]
        updates.set(index, ok ? 'ok' : 'wrong')
        if (!ok) wrong += 1
      }
      return finish(
        s,
        { ...pack, marks: replaceAt(pack.marks, updates), checksUsed: pack.checksUsed + 1 },
        [{ type: 'checked', scope: move.scope, wrong }],
      )
    }
    case 'reveal': {
      if (move.scope !== 'cell' && move.scope !== 'entry') return fail('bad-scope', 'Reveal works on a cell or an entry')
      const scoped = scopeCells(pack, move.scope, move.x, move.y, move.dir)
      if (!scoped.ok) return scoped
      const fresh = scoped.cells.filter((index) => !pack.revealed[index])
      if (fresh.length === 0) return fail('already-revealed', 'Those cells are already revealed')
      const letters = new Map<number, Letter | null>(fresh.map((index) => [index, pack.solution[index] ?? null]))
      const events: MoveEvent[] = fresh.map((index) => ({
        type: 'letter-set',
        x: index % pack.puzzle.width,
        y: Math.floor(index / pack.puzzle.width),
        letter: pack.solution[index] ?? null,
      }))
      return finish(
        s,
        {
          ...pack,
          entries: replaceAt(pack.entries, letters),
          marks: replaceAt(pack.marks, new Map(fresh.map((index) => [index, null]))),
          revealed: replaceAt(pack.revealed, new Map(fresh.map((index) => [index, true]))),
        },
        events,
      )
    }
  }
}

const isLetterOrNull = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && value !== '')

export const crosswordPack: RulePack<CrosswordConfig, CrosswordPackState, CrosswordMove> = {
  id: 'crossword',
  version: CROSSWORD_PACK_VERSION,
  capabilities,
  turnFlow: 'free',

  defaultConfig: () => ({}),
  parseConfig(input): Result<CrosswordConfig> {
    if (input === undefined || input === null) return okResult({})
    if (isRecord(input) && Object.keys(input).length === 0) return okResult({})
    return errResult('Crossword has no settings yet')
  },
  validateSetup(setup, _config) {
    const problems: string[] = []
    if (setup.pack !== 'crossword') problems.push(`Setup is for pack "${setup.pack}", not crossword`)
    if (setup.players.length !== 1) problems.push('Crossword is a solo game: it needs exactly 1 player')
    const resolved = resolvePuzzle(setup)
    if (!resolved.ok) problems.push(resolved.error)
    return problems
  },
  dictionaryNeeds(_config, setup) {
    const resolved = resolvePuzzle(setup)
    return { mode: 'none', languages: resolved.ok ? [resolved.value.puzzle.language] : setup.languages }
  },

  createState(setup, env) {
    const problems = crosswordPack.validateSetup(setup, {})
    const resolved = resolvePuzzle(setup)
    if (problems.length > 0 || !resolved.ok) throw new Error(`Invalid crossword setup: ${problems.join('; ')}`)
    const normalized = normalizeSetup(setup, resolved.value)
    const player = normalized.players[0]
    return {
      setup: normalized,
      players: [{ id: 0, name: player?.name ?? 'Player 1', score: 0 }],
      currentPlayerIndex: 0,
      status: 'in-progress',
      winners: [],
      turn: 0,
      pack: freshState(resolved.value.puzzle, env),
    }
  },

  validateMove(s, move): MoveCheck {
    const outcome = applyMove(s, move)
    return outcome.ok ? { ok: true } : outcome
  },
  applyMove,
  scoreMove(): ScoreBreakdown | null {
    return null
  },
  legalMoveKinds(s): MoveKind[] {
    return s.status === 'finished' ? [] : ['set-letter', 'check', 'reveal']
  },
  isFinished: (s) => s.status === 'finished',

  serialize(s) {
    return serializeEnvelope(s, CROSSWORD_PACK_VERSION, (pack) => ({
      entries: [...pack.entries],
      marks: [...pack.marks],
      revealed: [...pack.revealed],
      checksUsed: pack.checksUsed,
    }))
  },

  deserialize(json, env): Result<CrosswordSession> {
    const parsed = parseEnvelope(json, 'crossword', CROSSWORD_PACK_VERSION, env.cellTypes)
    if (!parsed.ok) return parsed
    const { setup, players, state } = parsed.value
    const problems = crosswordPack.validateSetup(setup, {})
    if (problems.length > 0) return errResult(`Saved game setup is not playable: ${problems.join('; ')}`)
    const resolved = resolvePuzzle(setup)
    if (!resolved.ok) return resolved
    const base = freshState(resolved.value.puzzle, env)
    const total = base.solution.length

    if (!isRecord(state)) return errResult('Saved game state must be an object')
    const { entries, marks, revealed, checksUsed } = state
    const alphabet = crosswordAlphabet(resolved.value.puzzle.language) ?? []
    if (!Array.isArray(entries) || entries.length !== total || !entries.every(isLetterOrNull)) {
      return errResult('Saved game letters do not match its puzzle')
    }
    if (
      !Array.isArray(marks) ||
      marks.length !== total ||
      !marks.every((mark) => mark === null || mark === 'ok' || mark === 'wrong')
    ) {
      return errResult('Saved game has invalid check marks')
    }
    if (!Array.isArray(revealed) || revealed.length !== total || !revealed.every((flag) => typeof flag === 'boolean')) {
      return errResult('Saved game has invalid revealed cells')
    }
    if (typeof checksUsed !== 'number' || !Number.isInteger(checksUsed) || checksUsed < 0) {
      return errResult('Saved game has an invalid check count')
    }
    for (let index = 0; index < total; index += 1) {
      const letter = entries[index] as string | null
      if (base.solution[index] === null) {
        if (letter !== null || marks[index] !== null || revealed[index] === true) {
          return errResult('Saved game has a letter on a black cell')
        }
      } else if (letter !== null && !alphabet.includes(letter)) {
        return errResult(`Saved game letter "${letter}" is not in the puzzle alphabet`)
      }
      if (revealed[index] === true && letter !== base.solution[index]) {
        return errResult('Saved game has a revealed cell that does not match the solution')
      }
    }
    const pack: CrosswordPackState = {
      ...base,
      entries: entries as (string | null)[],
      marks: marks as (CrosswordMark | null)[],
      revealed: revealed as boolean[],
      checksUsed,
    }
    const solved = isSolved(pack)
    if ((parsed.value.status === 'finished') !== solved) {
      return errResult('Saved game status does not match its letters')
    }
    return okResult({
      setup: normalizeSetup(setup, resolved.value),
      players,
      currentPlayerIndex: parsed.value.currentPlayerIndex,
      status: parsed.value.status,
      winners: parsed.value.winners,
      turn: parsed.value.turn,
      pack,
    })
  },
}

/**
 * The `SessionSetup` of a Board file v2 for the crossword pack (`data` is the
 * puzzle JSON; width and height come from the board). Errors are readable,
 * for example a solution that does not match the board's black cells.
 */
export function crosswordSetupFromBoardFile(file: BoardFile, playerName = 'Player 1'): Result<SessionSetup> {
  if (file.pack !== 'crossword') return errResult(`This board file is for the "${file.pack}" mode, not crossword`)
  const setup: SessionSetup = {
    pack: 'crossword',
    players: [{ name: playerName }],
    languages: [],
    board: file.board,
    config: {},
    data: { puzzle: file.data },
  }
  const resolved = resolvePuzzle(setup)
  if (!resolved.ok) return resolved
  return okResult(normalizeSetup(setup, resolved.value))
}

/** The Board file v2 (`pack: "crossword"`) of a valid puzzle: how a puzzle is saved and shared. */
export function crosswordBoardFile(puzzle: CrosswordPuzzle): BoardFile {
  const { width: _width, height: _height, ...data } = puzzle
  return { pack: 'crossword', board: crosswordPuzzleBoard(puzzle), config: {}, data }
}

