import { createDefaultCellTypeRegistry } from '../../cells'
import type { Letter } from '../../tiles'
import type { MoveEvent, MoveKind, ScoreBreakdown } from '../../schema/events'
import { parseEnvelope, serializeEnvelope } from '../../schema/envelope-json'
import { errResult, okResult, type Result } from '../../schema/result'
import type { PackEnv, SessionEnvelope, SessionSetup } from '../../schema/session'
import type { HasPackEnv, MoveCheck, MoveOutcome, PackCapabilities, RulePack } from '../types'
import { exchangeTiles, passTurn, placeMove } from './actions'
import { analyzePlacement, type ActionError } from './place'
import type { Placement } from '../shared'
import { checkMoveShape, isPlacementList, isStringList } from '../move-guard'
import { createGame, validateGameSetupFull, type GameState } from './state'

/** Lexcraft has nothing configurable yet (plan section 5.1). */
export type LexcraftConfig = Record<string, never>

/** Lexcraft's pack state: what `GameState` holds besides the envelope fields. */
export interface LexcraftPackState extends HasPackEnv {
  /** Row-major letters on the board (`null` = empty), same indexing as `board.cells`. */
  readonly letters: readonly (Letter | null)[]
  /** Shared bag; letters are drawn from the end. */
  readonly bag: readonly Letter[]
  /** One rack per player, indexed like `players`. */
  readonly racks: readonly (readonly Letter[])[]
  /** Consecutive passes since the last place or exchange. */
  readonly passStreak: number
}

export type LexcraftMove =
  | { readonly kind: 'place'; readonly placements: readonly Placement[] }
  | { readonly kind: 'exchange'; readonly letters: readonly Letter[] }
  | { readonly kind: 'pass' }

export type LexcraftSession = SessionEnvelope<LexcraftPackState>

export const LEXCRAFT_PACK_VERSION = 1

const capabilities: PackCapabilities = {
  label: 'Lexcraft',
  summary: 'Build words crossword-style on a board you can customize. Count-based scoring with cell multipliers.',
  players: { min: 1, max: 4 },
  languages: 'player-chosen',
  board: 'editable',
  boardPresets: [],
  features: {
    rack: true,
    bag: true,
    exchange: true,
    pass: true,
    clues: false,
    check: false,
    reveal: false,
    letterValues: false,
    blanks: false,
    handoffScreen: true,
  },
}

/** The legacy `GameState` view of a session (same data, the shape the engine functions take). */
export function toGameState(s: LexcraftSession): GameState {
  return {
    board: s.setup.board,
    letters: s.pack.letters,
    bag: s.pack.bag,
    racks: s.pack.racks,
    languages: s.setup.languages,
    players: s.players,
    currentPlayerIndex: s.currentPlayerIndex,
    status: s.status,
    passStreak: s.pack.passStreak,
    winners: s.winners,
    env: s.pack.env,
  }
}

/** A session from an engine `GameState` (the inverse of `toGameState`). */
export function fromGameState(game: GameState, setup: SessionSetup, turn: number): LexcraftSession {
  return {
    setup,
    players: game.players,
    currentPlayerIndex: game.currentPlayerIndex,
    status: game.status,
    winners: game.winners,
    turn,
    pack: { letters: game.letters, bag: game.bag, racks: game.racks, passStreak: game.passStreak, env: game.env },
  }
}

/**
 * A session for an engine `GameState` whose setup is derived from it (names,
 * languages, board, default config). For callers that hold a `GameState` and
 * want to drive it through the `RulePack` (the play UI).
 */
export function sessionFromGame(game: GameState, turn = 0): LexcraftSession {
  return fromGameState(
    game,
    {
      pack: 'lexcraft',
      players: game.players.map((player) => ({ name: player.name })),
      languages: game.languages,
      board: game.board,
      config: {},
    },
    turn,
  )
}

const toMoveError = (error: ActionError) =>
  error.words ? { code: error.code, message: error.message, words: error.words } : { code: error.code, message: error.message }

function newTiles(words: readonly { cells: readonly { x: number; y: number; letter: string; isNew: boolean }[] }[]) {
  const seen = new Set<string>()
  const tiles: { x: number; y: number; tile: { letter: string } }[] = []
  for (const word of words) {
    for (const cell of word.cells) {
      const key = `${cell.x},${cell.y}`
      if (!cell.isNew || seen.has(key)) continue
      seen.add(key)
      tiles.push({ x: cell.x, y: cell.y, tile: { letter: cell.letter } })
    }
  }
  return tiles
}

const MOVE_SHAPES = {
  place: (move: Record<string, unknown>) => isPlacementList(move.placements),
  exchange: (move: Record<string, unknown>) => isStringList(move.letters),
  pass: () => true,
}

function applyMove(s: LexcraftSession, move: LexcraftMove): MoveOutcome<LexcraftPackState> {
  const malformed = checkMoveShape(move, MOVE_SHAPES)
  if (malformed) return { ok: false, error: malformed }
  const game = toGameState(s)
  const player = s.currentPlayerIndex
  const events: MoveEvent[] = []
  let next: GameState
  let score = 0
  switch (move.kind) {
    case 'place': {
      const result = placeMove(game, move.placements)
      if (!result.ok) return { ok: false, error: toMoveError(result.error) }
      next = result.state
      score = result.score
      events.push(
        { type: 'placed', tiles: newTiles(result.words) },
        {
          type: 'scored',
          player,
          words: result.words.map((word) => ({ text: word.text, score: word.score })),
          total: result.score,
        },
      )
      break
    }
    case 'exchange': {
      const result = exchangeTiles(game, move.letters)
      if (!result.ok) return { ok: false, error: toMoveError(result.error) }
      next = result.state
      events.push({ type: 'exchanged', player, count: move.letters.length })
      break
    }
    case 'pass': {
      const result = passTurn(game)
      if (!result.ok) return { ok: false, error: toMoveError(result.error) }
      next = result.state
      events.push({ type: 'passed', player })
      break
    }
  }
  if (next.status === 'finished') events.push({ type: 'finished', winners: next.winners })
  return { ok: true, state: fromGameState(next, s.setup, s.turn + 1), events, score }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isLetterList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((letter) => typeof letter === 'string' && letter !== '')

export const lexcraftPack: RulePack<LexcraftConfig, LexcraftPackState, LexcraftMove> = {
  id: 'lexcraft',
  version: LEXCRAFT_PACK_VERSION,
  capabilities,
  turnFlow: 'sequential',

  defaultConfig: () => ({}),
  parseConfig(input): Result<LexcraftConfig> {
    if (input === undefined || input === null) return okResult({})
    if (isRecord(input) && Object.keys(input).length === 0) return okResult({})
    return errResult('Lexcraft has no settings yet')
  },
  validateSetup(setup, _config) {
    const problems = validateGameSetupFull(
      { players: setup.players, languages: setup.languages, board: setup.board },
      createDefaultCellTypeRegistry(),
    )
    if (setup.pack !== 'lexcraft') problems.push(`Setup is for pack "${setup.pack}", not lexcraft`)
    return problems
  },
  dictionaryNeeds: (_config, setup) => ({ mode: 'validate-words', languages: setup.languages }),

  createState(setup, env: PackEnv) {
    const game = createGame(
      { players: setup.players, languages: setup.languages, board: setup.board },
      { dictionary: env.dictionary, cellTypes: env.cellTypes, random: env.random },
    )
    return fromGameState(game, setup, 0)
  },

  validateMove(s, move): MoveCheck {
    const outcome = applyMove(s, move)
    return outcome.ok ? { ok: true } : outcome
  },
  applyMove,
  scoreMove(s, move): ScoreBreakdown | null {
    if (checkMoveShape(move, MOVE_SHAPES) || move.kind !== 'place' || s.status !== 'in-progress') return null
    const result = analyzePlacement(toGameState(s), move.placements)
    if (!result.ok) return null
    const { words, score } = result.analysis
    return { total: score, words: words.map((word) => ({ text: word.text, score: word.score })), bonuses: [] }
  },
  legalMoveKinds(s): MoveKind[] {
    if (s.status !== 'in-progress') return []
    return s.pack.bag.length > 0 ? ['place', 'exchange', 'pass'] : ['place', 'pass']
  },
  isFinished: (s) => s.status === 'finished',

  serialize(s) {
    return serializeEnvelope(s, LEXCRAFT_PACK_VERSION, (pack) => ({
      // Board letters are tiles in the shared schema (`{ letter }`); Lexcraft sets no value or blank.
      letters: pack.letters.map((letter) => (letter === null ? null : { letter })),
      bag: [...pack.bag],
      racks: pack.racks.map((rack) => [...rack]),
      passStreak: pack.passStreak,
    }))
  },

  deserialize(json, env): Result<LexcraftSession> {
    const parsed = parseEnvelope(json, 'lexcraft', LEXCRAFT_PACK_VERSION, env.cellTypes)
    if (!parsed.ok) return parsed
    const { setup, players, state } = parsed.value
    const problems = lexcraftPack.validateSetup(setup, {})
    if (problems.length > 0) return errResult(`Saved game setup is not playable: ${problems.join('; ')}`)

    if (!isRecord(state)) return errResult('Saved game state must be an object')
    const { letters, bag, racks, passStreak } = state
    if (!Array.isArray(letters) || letters.length !== setup.board.cells.length) {
      return errResult('Saved game letters do not match its board')
    }
    const boardLetters: (Letter | null)[] = []
    for (const tile of letters) {
      if (tile === null) boardLetters.push(null)
      else if (isRecord(tile) && typeof tile.letter === 'string' && tile.letter !== '') boardLetters.push(tile.letter)
      else return errResult('Saved game has an invalid board letter')
    }
    if (!isLetterList(bag)) return errResult('Saved game has an invalid bag')
    if (!Array.isArray(racks) || racks.length !== players.length || !racks.every(isLetterList)) {
      return errResult('Saved game has invalid racks')
    }
    if (typeof passStreak !== 'number' || !Number.isInteger(passStreak) || passStreak < 0) {
      return errResult('Saved game has an invalid pass streak')
    }
    return okResult({
      setup,
      players,
      currentPlayerIndex: parsed.value.currentPlayerIndex,
      status: parsed.value.status,
      winners: parsed.value.winners,
      turn: parsed.value.turn,
      pack: { letters: boardLetters, bag, racks, passStreak, env },
    })
  },
}
