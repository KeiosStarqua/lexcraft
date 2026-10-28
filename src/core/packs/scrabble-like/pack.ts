import { isValidBoardSize } from '../../board'
import { createDefaultCellTypeRegistry, isStartCell } from '../../cells'
import { parseEnvelope, serializeEnvelope } from '../../schema/envelope-json'
import type { MoveEvent, MoveKind, ScoreBreakdown } from '../../schema/events'
import { errResult, okResult, type Result } from '../../schema/result'
import type { PackEnv, SessionSetup } from '../../schema/session'
import type { Tile } from '../../schema/tile'
import { RACK_SIZE, shuffle } from '../../tiles'
import { checkMoveShape, isPlacementList, isTileRefList } from '../move-guard'
import type { MoveCheck, MoveOutcome, PackCapabilities, RulePack } from '../types'
import { withModeBoard, PREMIUM_15_ID } from './boards'
import { DEFAULT_SCRABBLE_LIKE_CONFIG, parseScrabbleLikeConfig, type ScrabbleLikeConfig } from './config'
import { analyzePlay, error, rackValue, takeFromRack } from './play'
import { createTileBag, hasTileTable } from './tables'
import type { EndReport, ScrabbleLikeMove, ScrabbleLikePackState, ScrabbleLikeSession } from './types'

export const SCRABBLE_LIKE_PACK_VERSION = 1
export const SCRABBLE_LIKE_MIN_PLAYERS = 1
export const SCRABBLE_LIKE_MAX_PLAYERS = 4

const capabilities: PackCapabilities = {
  label: 'Word Rack',
  summary: 'Build words with lettered tiles worth points. Premium cells, blank tiles and a bonus for using a full rack.',
  players: { min: SCRABBLE_LIKE_MIN_PLAYERS, max: SCRABBLE_LIKE_MAX_PLAYERS },
  languages: 'player-chosen',
  board: 'editable',
  boardPresets: [{ id: PREMIUM_15_ID, label: 'Premium 15×15' }],
  features: {
    rack: true, bag: true, exchange: true, pass: true,
    clues: false, check: false, reveal: false,
    letterValues: true, blanks: true, handoffScreen: true,
  },
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const draw = (bag: readonly Tile[], count: number): { drawn: Tile[]; bag: Tile[] } => {
  const n = Math.max(0, Math.min(count, bag.length))
  return { drawn: bag.slice(bag.length - n), bag: bag.slice(0, bag.length - n) }
}

const withRack = (s: ScrabbleLikeSession, rack: readonly Tile[]) =>
  s.pack.racks.map((existing, index) => (index === s.currentPlayerIndex ? rack : existing))

const nextPlayer = (s: ScrabbleLikeSession) => (s.currentPlayerIndex + 1) % s.players.length

/** Consecutive passes that end the game (Q7): one per player, a full round, unless configured. */
const scorelessLimit = (s: ScrabbleLikeSession) => s.pack.config.maxScorelessTurns ?? s.players.length

/**
 * Ends the game. `standard` (Q8): after a rack-out every other player loses
 * the points left on their rack and the player who went out gains their sum;
 * after passes each player just loses their own. `none` changes no score. The
 * highest score wins, ties share.
 */
function finish(s: ScrabbleLikeSession, reason: EndReport['reason']): ScrabbleLikeSession {
  const standard = s.pack.config.endAdjustment === 'standard'
  const out = s.currentPlayerIndex
  const remaining = s.pack.racks.map(rackValue)
  const othersTotal = remaining.reduce((sum, value, index) => (index === out ? sum : sum + value), 0)
  const adjustments = s.players.map((player) => {
    const left = remaining[player.id] ?? 0
    let delta = 0
    if (standard) {
      if (reason === 'passes') delta = -left
      else delta = player.id === out ? othersTotal : -left
    }
    return { player: player.id, remaining: left, delta }
  })
  const players = s.players.map((player) => ({
    ...player,
    score: player.score + (adjustments[player.id]?.delta ?? 0),
  }))
  const best = Math.max(...players.map((player) => player.score))
  return {
    ...s,
    players,
    status: 'finished',
    winners: players.filter((player) => player.score === best).map((player) => player.id),
    pack: { ...s.pack, endReport: { reason, adjustments } },
  }
}

const MOVE_SHAPES = {
  place: (move: Record<string, unknown>) => isPlacementList(move.placements),
  exchange: (move: Record<string, unknown>) => isTileRefList(move.tiles),
  pass: () => true,
}

function applyMove(s: ScrabbleLikeSession, move: ScrabbleLikeMove): MoveOutcome<ScrabbleLikePackState> {
  const malformed = checkMoveShape(move, MOVE_SHAPES)
  if (malformed) return { ok: false, error: malformed }
  if (s.status !== 'in-progress') return error('game-over', 'The game is over')
  const player = s.currentPlayerIndex
  const events: MoveEvent[] = []
  let next: ScrabbleLikeSession
  let score = 0

  switch (move.kind) {
    case 'place': {
      const result = analyzePlay(s, move.placements, true)
      if (!result.ok) return result
      const { analysis } = result
      const refill = draw(s.pack.bag, RACK_SIZE - analysis.rest.length)
      const rack = [...analysis.rest, ...refill.drawn]
      score = analysis.total
      next = {
        ...s,
        players: s.players.map((p) => (p.id === player ? { ...p, score: p.score + analysis.total } : p)),
        turn: s.turn + 1,
        pack: { ...s.pack, letters: analysis.letters, bag: refill.bag, racks: withRack(s, rack), passStreak: 0 },
      }
      next = rack.length === 0 && refill.bag.length === 0 ? finish(next, 'rack-out') : { ...next, currentPlayerIndex: nextPlayer(next) }
      events.push(
        { type: 'placed', tiles: analysis.placed },
        {
          type: 'scored',
          player,
          words: analysis.words.map((word) => ({ text: word.text, score: word.score })),
          total: analysis.total,
        },
      )
      break
    }
    case 'exchange': {
      if (move.tiles.length === 0) return error('no-tiles', 'Choose at least one tile to exchange')
      const { exchangeMinBag } = s.pack.config
      if (s.pack.bag.length < Math.max(exchangeMinBag, move.tiles.length)) {
        return error('bag-too-small', `Exchange needs at least ${Math.max(exchangeMinBag, move.tiles.length)} tiles in the bag`)
      }
      const taken = takeFromRack(s.pack.racks[player] ?? [], move.tiles)
      if (!taken) return error('letter-not-in-rack', 'You do not have those tiles')
      const refill = draw(s.pack.bag, taken.taken.length)
      const bag = shuffle([...refill.bag, ...taken.taken], s.pack.env.random)
      next = {
        ...s,
        turn: s.turn + 1,
        pack: { ...s.pack, bag, racks: withRack(s, [...taken.rest, ...refill.drawn]), passStreak: 0 },
      }
      next = { ...next, currentPlayerIndex: nextPlayer(next) }
      events.push({ type: 'exchanged', player, count: move.tiles.length })
      break
    }
    case 'pass': {
      next = { ...s, turn: s.turn + 1, pack: { ...s.pack, passStreak: s.pack.passStreak + 1 } }
      next = next.pack.passStreak >= scorelessLimit(next) ? finish(next, 'passes') : { ...next, currentPlayerIndex: nextPlayer(next) }
      events.push({ type: 'passed', player })
      break
    }
  }
  if (next.status === 'finished') events.push({ type: 'finished', winners: next.winners })
  return { ok: true, state: next, events, score }
}

function validateSetup(setup: SessionSetup, config: ScrabbleLikeConfig | unknown): string[] {
  const problems: string[] = []
  if (setup.pack !== 'scrabble-like') problems.push(`Setup is for pack "${setup.pack}", not scrabble-like`)
  const { players, languages, board } = setup
  if (players.length < SCRABBLE_LIKE_MIN_PLAYERS || players.length > SCRABBLE_LIKE_MAX_PLAYERS) {
    problems.push(`Players must be between ${SCRABBLE_LIKE_MIN_PLAYERS} and ${SCRABBLE_LIKE_MAX_PLAYERS}`)
  }
  if (languages.length < 1) problems.push('Choose at least one language')
  for (const language of languages) {
    if (!hasTileTable(language)) problems.push(`No tiles available for "${language}"`)
  }
  if (!isValidBoardSize(board.width, board.height)) problems.push('Board size is outside the allowed range')
  if (board.cells.length !== board.width * board.height) problems.push('Board cells do not match its size')
  const cellTypes = createDefaultCellTypeRegistry()
  if (board.cells.some((id) => !cellTypes.has(id))) problems.push('Board uses unknown cell types')
  else if (!board.cells.some((id) => isStartCell(cellTypes.get(id)))) problems.push('Board needs at least one start cell')
  const parsed = parseScrabbleLikeConfig(config)
  if (!parsed.ok) problems.push(parsed.error)
  return problems
}

const serializeTile = (tile: Tile) =>
  tile.blank === true ? { letter: tile.letter, blank: true, value: 0 } : { letter: tile.letter, value: tile.value ?? 0 }

function parseTile(input: unknown, allowEmptyFace: boolean): Tile | null {
  if (!isRecord(input) || typeof input.letter !== 'string') return null
  if (typeof input.value !== 'number' || !Number.isInteger(input.value) || input.value < 0) return null
  if (input.blank === true) return input.value === 0 && (allowEmptyFace || input.letter !== '') ? { letter: input.letter, blank: true, value: 0 } : null
  if (input.blank !== undefined && input.blank !== false) return null
  return input.letter === '' ? null : { letter: input.letter, value: input.value }
}

function parseTiles(input: unknown, allowEmptyFace: boolean): Tile[] | null {
  if (!Array.isArray(input)) return null
  const tiles: Tile[] = []
  for (const item of input) {
    const tile = parseTile(item, allowEmptyFace)
    if (!tile) return null
    tiles.push(tile)
  }
  return tiles
}

function parseEndReport(input: unknown, players: number): Result<EndReport | null> {
  if (input === null) return okResult(null)
  if (!isRecord(input) || (input.reason !== 'rack-out' && input.reason !== 'passes') || !Array.isArray(input.adjustments)) {
    return errResult('Saved game has an invalid end report')
  }
  const adjustments: EndReport['adjustments'][number][] = []
  for (const [index, item] of input.adjustments.entries()) {
    if (
      !isRecord(item) || item.player !== index ||
      typeof item.remaining !== 'number' || !Number.isInteger(item.remaining) ||
      typeof item.delta !== 'number' || !Number.isInteger(item.delta)
    ) {
      return errResult('Saved game has an invalid end report')
    }
    adjustments.push({ player: index, remaining: item.remaining, delta: item.delta })
  }
  if (adjustments.length !== players) return errResult('Saved game has an invalid end report')
  return okResult({ reason: input.reason, adjustments })
}

export const scrabbleLikePack: RulePack<ScrabbleLikeConfig, ScrabbleLikePackState, ScrabbleLikeMove> = {
  id: 'scrabble-like',
  version: SCRABBLE_LIKE_PACK_VERSION,
  capabilities,
  turnFlow: 'sequential',

  defaultConfig: () => ({ ...DEFAULT_SCRABBLE_LIKE_CONFIG }),
  parseConfig: parseScrabbleLikeConfig,
  validateSetup,
  dictionaryNeeds: (_config, setup) => ({ mode: 'validate-words', languages: setup.languages }),

  createState(setup, env: PackEnv): ScrabbleLikeSession {
    const problems = validateSetup(setup, setup.config)
    if (problems.length > 0) throw new Error(`Invalid game setup: ${problems.join('; ')}`)
    const config = (parseScrabbleLikeConfig(setup.config) as { value: ScrabbleLikeConfig }).value
    const board = withModeBoard(setup.board)

    let bag = createTileBag(setup.languages, env.random)
    const racks: Tile[][] = []
    for (let i = 0; i < setup.players.length; i += 1) {
      const dealt = draw(bag, RACK_SIZE)
      racks.push(dealt.drawn)
      bag = dealt.bag
    }
    return {
      setup: { ...setup, board },
      players: setup.players.map((player, id) => ({ id, name: player.name, score: 0 })),
      currentPlayerIndex: 0,
      status: 'in-progress',
      winners: [],
      turn: 0,
      pack: {
        config,
        letters: Array.from({ length: board.cells.length }, () => null),
        bag,
        racks,
        passStreak: 0,
        endReport: null,
        env,
      },
    }
  },

  validateMove(s, move): MoveCheck {
    const outcome = applyMove(s, move)
    return outcome.ok ? { ok: true } : outcome
  },
  applyMove,
  /** Points a play would earn, words and full-rack bonus. The dictionary is not asked (use `validateMove`). */
  scoreMove(s, move): ScoreBreakdown | null {
    if (checkMoveShape(move, MOVE_SHAPES) || move.kind !== 'place' || s.status !== 'in-progress') return null
    const result = analyzePlay(s, move.placements, false)
    if (!result.ok) return null
    const { words, bonus, total } = result.analysis
    return {
      total,
      words: words.map((word) => ({ text: word.text, score: word.score })),
      bonuses: bonus > 0 ? [{ label: 'Full rack', points: bonus }] : [],
    }
  },
  legalMoveKinds(s): MoveKind[] {
    if (s.status !== 'in-progress') return []
    return s.pack.bag.length >= s.pack.config.exchangeMinBag && s.pack.bag.length > 0
      ? ['place', 'exchange', 'pass']
      : ['place', 'pass']
  },
  isFinished: (s) => s.status === 'finished',

  serialize(s) {
    return serializeEnvelope(s, SCRABBLE_LIKE_PACK_VERSION, (pack) => ({
      letters: pack.letters.map((tile) => (tile === null ? null : serializeTile(tile))),
      bag: pack.bag.map(serializeTile),
      racks: pack.racks.map((rack) => rack.map(serializeTile)),
      passStreak: pack.passStreak,
      endReport: pack.endReport,
    }))
  },

  deserialize(json, env): Result<ScrabbleLikeSession> {
    const parsed = parseEnvelope(json, 'scrabble-like', SCRABBLE_LIKE_PACK_VERSION, env.cellTypes)
    if (!parsed.ok) return parsed
    const { setup, players, state } = parsed.value
    const problems = validateSetup(setup, setup.config)
    if (problems.length > 0) return errResult(`Saved game setup is not playable: ${problems.join('; ')}`)
    const config = parseScrabbleLikeConfig(setup.config)
    if (!config.ok) return config

    if (!isRecord(state)) return errResult('Saved game state must be an object')
    if (!Array.isArray(state.letters) || state.letters.length !== setup.board.cells.length) {
      return errResult('Saved game letters do not match its board')
    }
    const letters: (Tile | null)[] = []
    for (const item of state.letters) {
      if (item === null) {
        letters.push(null)
        continue
      }
      const tile = parseTile(item, false)
      if (!tile) return errResult('Saved game has an invalid board tile')
      letters.push(tile)
    }
    const bag = parseTiles(state.bag, true)
    if (!bag) return errResult('Saved game has an invalid bag')
    if (!Array.isArray(state.racks) || state.racks.length !== players.length) return errResult('Saved game has invalid racks')
    const racks: Tile[][] = []
    for (const item of state.racks) {
      const rack = parseTiles(item, true)
      if (!rack || rack.length > RACK_SIZE) return errResult('Saved game has invalid racks')
      racks.push(rack)
    }
    const streak = state.passStreak
    if (typeof streak !== 'number' || !Number.isInteger(streak) || streak < 0) {
      return errResult('Saved game has an invalid scoreless streak')
    }
    const endReport = parseEndReport(state.endReport ?? null, players.length)
    if (!endReport.ok) return endReport
    if ((parsed.value.status === 'finished') !== (endReport.value !== null)) {
      return errResult('Saved game end report does not match its status')
    }
    return okResult({
      setup,
      players,
      currentPlayerIndex: parsed.value.currentPlayerIndex,
      status: parsed.value.status,
      winners: parsed.value.winners,
      turn: parsed.value.turn,
      pack: { config: config.value, letters, bag, racks, passStreak: streak, endReport: endReport.value, env },
    })
  },
}

