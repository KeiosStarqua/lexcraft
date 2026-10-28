import { sanitizeNickname } from '../rooms/nickname'
import { MAX_ROOM_PLAYERS, MIN_ROOM_PLAYERS, TABLE_PATTERN, VENUE_PATTERN } from '../rooms/constants'
import { errResult, okResult, type Result } from '../schema/result'
import { isPackId, type PackId } from '../schema/pack-id'
import { FRIENDLY_BET_SEATS, USER_ID_PATTERN } from './constants'
import { sanitizeRewardDescription, type ChallengeMode } from './challenge'

/**
 * What the rooms server sends the account service when a room ends (plan 3.3):
 * one record per room, keyed by `roomKey`, so a retry never duplicates. It is
 * a record of what happened, not a rule: nothing here feeds back into a game.
 */

/** Why the room ended (room administration, `DESIGN.md` Q3). */
export const MATCH_REASONS = ['completed', 'ended', 'expired'] as const
export type MatchReason = (typeof MATCH_REASONS)[number]

/**
 * Per-seat outcome. `completed`: one `win` and the rest `loss`, or two or more
 * `tie` (the shared top score) and the rest `loss`. `ended` / `expired`: every
 * seat is `none` (no winner recorded).
 */
export const MATCH_RESULTS = ['win', 'loss', 'tie', 'none'] as const
export type MatchResult = (typeof MATCH_RESULTS)[number]

export interface MatchPlayerInput {
  /** 0..players-1, in order. */
  readonly seat: number
  readonly nickname: string
  /** Account user id for a ticketed seat, `null` for a guest. */
  readonly userId: string | null
  readonly score: number
  readonly result: MatchResult
}

export interface MatchRecordInput {
  /** The room id (UUID-shaped). The idempotency key. */
  readonly roomKey: string
  readonly venue: string
  readonly table: string | null
  readonly packId: PackId
  readonly rewardMode: ChallengeMode
  /** The cleaned agreement; `null` exactly when `rewardMode` is `friendly`. */
  readonly rewardText: string | null
  /** Epoch ms when the last seat agreed; `null` exactly when `rewardMode` is `friendly`. */
  readonly agreedAt: number | null
  readonly reason: MatchReason
  /** Epoch ms. */
  readonly startedAt: number
  /** Epoch ms, not before `startedAt`. */
  readonly finishedAt: number
  readonly players: readonly MatchPlayerInput[]
}

const ROOM_KEY_PATTERN = /^[A-Za-z0-9-]{8,64}$/
const MAX_SCORE = 100_000

const TOP_KEYS = 'agreedAt,finishedAt,packId,players,reason,rewardMode,rewardText,roomKey,startedAt,table,venue'
const PLAYER_KEYS = 'nickname,result,score,seat,userId'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const keysOf = (record: Record<string, unknown>): string => Object.keys(record).sort().join(',')
const isEpoch = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0

function parsePlayer(input: unknown, index: number): Result<MatchPlayerInput> {
  const at = `players[${index}]`
  if (!isRecord(input)) return errResult(`${at} must be an object`)
  if (keysOf(input) !== PLAYER_KEYS) return errResult(`${at} has missing or unexpected fields`)
  const { seat, nickname, userId, score, result } = input
  if (seat !== index) return errResult(`${at}.seat must be ${index}`)
  if (typeof nickname !== 'string' || sanitizeNickname(nickname) !== nickname) return errResult(`${at}.nickname is not clean`)
  if (userId !== null && (typeof userId !== 'string' || !USER_ID_PATTERN.test(userId))) {
    return errResult(`${at}.userId is invalid`)
  }
  if (!Number.isSafeInteger(score) || (score as number) < 0 || (score as number) > MAX_SCORE) {
    return errResult(`${at}.score is invalid`)
  }
  if (typeof result !== 'string' || !(MATCH_RESULTS as readonly string[]).includes(result)) {
    return errResult(`${at}.result is invalid`)
  }
  return okResult({ seat: index, nickname, userId, score: score as number, result: result as MatchResult })
}

function checkOutcome(reason: MatchReason, players: readonly MatchPlayerInput[]): string | null {
  const count = (result: MatchResult) => players.filter((p) => p.result === result).length
  if (reason !== 'completed') return count('none') === players.length ? null : 'An unfinished game records no winner'
  if (count('none') > 0) return 'A completed game has a result for every seat'
  const wins = count('win')
  const ties = count('tie')
  if (!((wins === 1 && ties === 0) || (wins === 0 && ties >= 2))) return 'A completed game has one winner or a tie of two or more'
  const top = Math.max(...players.map((p) => p.score))
  const leadersOk = players.every((p) => (p.result === 'loss' ? p.score < top : p.score === top))
  return leadersOk ? null : 'Winners hold the top score and losers score less'
}

/**
 * Validates an untrusted match record (the account service runs it on every
 * internal POST). Strict: unknown keys, uncleaned text and inconsistent
 * outcomes are errors, never silently repaired. Returns a copy in canonical
 * key order.
 */
export function parseMatchRecordInput(input: unknown): Result<MatchRecordInput> {
  if (!isRecord(input)) return errResult('Match record must be an object')
  if (keysOf(input) !== TOP_KEYS) return errResult('Match record has missing or unexpected fields')
  const { roomKey, venue, table, packId, rewardMode, rewardText, agreedAt, reason, startedAt, finishedAt, players } = input

  if (typeof roomKey !== 'string' || !ROOM_KEY_PATTERN.test(roomKey)) return errResult('roomKey is invalid')
  if (typeof venue !== 'string' || !VENUE_PATTERN.test(venue)) return errResult('venue is invalid')
  if (table !== null && (typeof table !== 'string' || !TABLE_PATTERN.test(table))) return errResult('table is invalid')
  if (!isPackId(packId)) return errResult('packId is invalid')
  if (rewardMode !== 'friendly' && rewardMode !== 'friendly-bet') return errResult('rewardMode is invalid')
  if (typeof reason !== 'string' || !(MATCH_REASONS as readonly string[]).includes(reason)) return errResult('reason is invalid')
  if (!isEpoch(startedAt) || !isEpoch(finishedAt) || finishedAt < startedAt) return errResult('Timestamps are invalid')

  if (!Array.isArray(players) || players.length < MIN_ROOM_PLAYERS || players.length > MAX_ROOM_PLAYERS) {
    return errResult(`A match has ${MIN_ROOM_PLAYERS} to ${MAX_ROOM_PLAYERS} players`)
  }
  const parsed: MatchPlayerInput[] = []
  for (const [index, raw] of players.entries()) {
    const player = parsePlayer(raw, index)
    if (!player.ok) return player
    parsed.push(player.value)
  }
  const ids = parsed.flatMap((p) => (p.userId === null ? [] : [p.userId]))
  if (new Set(ids).size !== ids.length) return errResult('A user cannot hold two seats')
  const outcome = checkOutcome(reason as MatchReason, parsed)
  if (outcome) return errResult(outcome)

  if (rewardMode === 'friendly') {
    if (rewardText !== null || agreedAt !== null) return errResult('A friendly game carries no agreement')
  } else {
    if (parsed.length !== FRIENDLY_BET_SEATS) return errResult('A Friendly Bet is for exactly two players')
    const text = sanitizeRewardDescription(rewardText)
    if (!text.ok || text.value !== rewardText) return errResult('rewardText is not a clean agreement')
    if (!isEpoch(agreedAt) || agreedAt > finishedAt) return errResult('agreedAt is invalid')
  }

  return okResult({
    roomKey,
    venue,
    table,
    packId,
    rewardMode,
    rewardText: rewardText as string | null,
    agreedAt: agreedAt as number | null,
    reason: reason as MatchReason,
    startedAt,
    finishedAt,
    players: parsed,
  })
}

/** Canonical JSON of a record: fixed key order, the exact body of the internal POST. */
export function serializeMatchRecordInput(record: MatchRecordInput): string {
  return JSON.stringify({
    roomKey: record.roomKey,
    venue: record.venue,
    table: record.table,
    packId: record.packId,
    rewardMode: record.rewardMode,
    rewardText: record.rewardText,
    agreedAt: record.agreedAt,
    reason: record.reason,
    startedAt: record.startedAt,
    finishedAt: record.finishedAt,
    players: record.players.map((p) => ({
      seat: p.seat,
      nickname: p.nickname,
      userId: p.userId,
      score: p.score,
      result: p.result,
    })),
  })
}
