import { createDefaultCellTypeRegistry, type CellTypeRegistry } from '../cells'
import { parseBoard, serializeBoard } from '../board'
import { isPackId, type PackId } from './pack-id'
import { errResult, okResult, type Result } from './result'
import type { EnvelopePlayer, SessionEnvelope, SessionSetup } from './session'

/**
 * The pack-neutral part of a saved session (`RulePack.serialize` output). The
 * pack's own state is `pack`; everything else is read by generic code.
 */
export interface EnvelopeJson {
  readonly pack: PackId
  readonly packVersion: number
  readonly setup: SetupJson
  readonly players: readonly EnvelopePlayer[]
  readonly currentPlayerIndex: number
  readonly status: 'in-progress' | 'finished'
  readonly winners: readonly number[]
  readonly turn: number
  readonly state: unknown
}

export interface SetupJson {
  readonly pack: PackId
  readonly players: readonly { readonly name: string }[]
  readonly languages: readonly string[]
  readonly board: ReturnType<typeof serializeBoard>
  readonly config: unknown
  readonly data?: unknown
  readonly seed?: number
}

export function serializeSetup(setup: SessionSetup): SetupJson {
  return {
    pack: setup.pack,
    players: setup.players.map((player) => ({ name: player.name })),
    languages: [...setup.languages],
    board: serializeBoard(setup.board),
    config: setup.config,
    ...(setup.data === undefined ? {} : { data: setup.data }),
    ...(setup.seed === undefined ? {} : { seed: setup.seed }),
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

export function parseSetup(
  input: unknown,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): Result<SessionSetup> {
  if (!isRecord(input)) return errResult('Setup must be an object')
  const { pack, players, languages, board, config, data, seed } = input
  if (!isPackId(pack)) return errResult(`Unknown pack: ${String(pack)}`)
  if (!Array.isArray(players) || !players.every((p) => isRecord(p) && typeof p.name === 'string')) {
    return errResult('Setup players must be a list of named players')
  }
  if (!Array.isArray(languages) || !languages.every((l) => typeof l === 'string')) {
    return errResult('Setup languages must be a list of language codes')
  }
  const parsedBoard = parseBoard(board, registry)
  if (!parsedBoard.ok) return errResult(parsedBoard.error)
  if (seed !== undefined && typeof seed !== 'number') return errResult('Setup seed must be a number')
  return okResult({
    pack,
    players: players.map((p) => ({ name: (p as { name: string }).name })),
    languages: languages as string[],
    board: parsedBoard.board,
    config: config ?? {},
    ...(data === undefined ? {} : { data }),
    ...(seed === undefined ? {} : { seed }),
  })
}

export function serializeEnvelope<S>(
  s: SessionEnvelope<S>,
  packVersion: number,
  serializeState: (state: S) => unknown,
): EnvelopeJson {
  return {
    pack: s.setup.pack,
    packVersion,
    setup: serializeSetup(s.setup),
    players: s.players.map((p) => ({ id: p.id, name: p.name, score: p.score })),
    currentPlayerIndex: s.currentPlayerIndex,
    status: s.status,
    winners: [...s.winners],
    turn: s.turn,
    state: serializeState(s.pack),
  }
}

export interface ParsedEnvelope {
  readonly setup: SessionSetup
  readonly players: readonly EnvelopePlayer[]
  readonly currentPlayerIndex: number
  readonly status: 'in-progress' | 'finished'
  readonly winners: readonly number[]
  readonly turn: number
  /** The pack's own state, still unvalidated JSON. */
  readonly state: unknown
}

/**
 * Validates the pack-neutral part of a saved session for `expected` at
 * `packVersion`; the caller validates `state`. Never throws.
 */
export function parseEnvelope(
  input: unknown,
  expected: PackId,
  packVersion: number,
  registry: CellTypeRegistry = createDefaultCellTypeRegistry(),
): Result<ParsedEnvelope> {
  if (!isRecord(input)) return errResult('Saved game must be an object')
  if (input.pack !== expected) return errResult(`Saved game is for pack ${String(input.pack)}, not ${expected}`)
  if (input.packVersion !== packVersion) {
    return errResult(`Unsupported ${expected} save version: ${String(input.packVersion)}`)
  }
  const setup = parseSetup(input.setup, registry)
  if (!setup.ok) return setup
  if (setup.value.pack !== expected) return errResult('Saved game setup is for another pack')

  const { players, currentPlayerIndex, status, winners, turn, state } = input
  if (!Array.isArray(players) || players.length !== setup.value.players.length) {
    return errResult('Saved game players do not match its setup')
  }
  const parsedPlayers: EnvelopePlayer[] = []
  for (const [index, p] of players.entries()) {
    if (!isRecord(p) || p.id !== index || typeof p.name !== 'string' || typeof p.score !== 'number' || !Number.isFinite(p.score)) {
      return errResult('Saved game has an invalid player')
    }
    parsedPlayers.push({ id: index, name: p.name, score: p.score })
  }
  if (!isCount(currentPlayerIndex) || currentPlayerIndex >= parsedPlayers.length) {
    return errResult('Saved game has an invalid current player')
  }
  if (status !== 'in-progress' && status !== 'finished') return errResult('Saved game has an invalid status')
  if (!Array.isArray(winners) || !winners.every((w) => isCount(w) && w < parsedPlayers.length)) {
    return errResult('Saved game has invalid winners')
  }
  if (!isCount(turn)) return errResult('Saved game has an invalid turn counter')
  if (state === undefined) return errResult('Saved game has no state')
  return okResult({
    setup: setup.value,
    players: parsedPlayers,
    currentPlayerIndex,
    status,
    winners: winners as number[],
    turn,
    state,
  })
}
