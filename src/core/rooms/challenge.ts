import {
  FRIENDLY,
  isChallengeMode,
  sanitizeRewardDescription,
  type Challenge,
  type ChallengeMode,
} from '../account/challenge'
import { FRIENDLY_BET_SEATS } from '../account/constants'
import type { MatchReason } from '../account/match-record'
import type { GameState } from '../game'
import { errResult, okResult, type Result } from '../schema/result'
import type { Room, RoomOutcome, RoomPlayer } from './types'

/**
 * Friendly / Friendly Bet inside a room (plan 4.2, unit F1). Room
 * administration, not a rule: nothing here reads or changes the engine, the
 * scoring or a pack. The shared sanitiser and shape live in `account/challenge`
 * (rooms imports it, never the other way round, so there is no cycle).
 */

/** A challenge as a client sends it: the description is raw text, cleaned here. */
export interface ChallengeInput {
  readonly mode: ChallengeMode
  /** Friendly Bet only; absent for `friendly`. */
  readonly description?: string
}

/**
 * Turns an untrusted proposal into a stored `Challenge`. A Friendly Bet needs
 * exactly two seats and a description of 1 to 80 characters after sanitising;
 * plain Friendly carries no description. Never throws.
 */
export function normalizeChallenge(input: unknown, maxPlayers: number): Result<Challenge> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return errResult('Challenge must be an object')
  }
  const { mode, description } = input as Record<string, unknown>
  if (!isChallengeMode(mode)) return errResult('Challenge mode is not supported')
  if (mode === 'friendly') {
    return description === undefined ? okResult(FRIENDLY) : errResult('A friendly game carries no agreement')
  }
  if (maxPlayers !== FRIENDLY_BET_SEATS) return errResult('A Friendly Bet is for exactly two players')
  const cleaned = sanitizeRewardDescription(description)
  if (!cleaned.ok) return cleaned
  return okResult({ mode: 'friendly-bet', description: cleaned.value })
}

export function sameChallenge(a: Challenge, b: Challenge): boolean {
  if (a.mode !== b.mode) return false
  return a.mode === 'friendly' || (b.mode === 'friendly-bet' && a.description === b.description)
}

/**
 * Has this seat accepted the proposal? Plain Friendly has nothing to accept
 * (always true); in a Friendly Bet the host's proposal counts as the host's
 * agreement and every other seat must tap agree.
 */
export function seatAgreed(room: Room, player: RoomPlayer): boolean {
  if (room.challenge.mode === 'friendly') return true
  return player.seat === room.host || player.agreedAt !== null
}

/** Every seated player agreed (what `startRoom` waits for). */
export function allAgreed(room: Room): boolean {
  return room.players.every((player) => seatAgreed(room, player))
}

/**
 * Epoch ms of the last acceptance in a Friendly Bet: the latest `agreedAt` of
 * the non-host seats. `null` when nobody besides the host has agreed.
 */
export function lastAgreedAt(room: Room): number | null {
  const times = room.players.flatMap((player) => (player.agreedAt === null ? [] : [player.agreedAt]))
  return times.length === 0 ? null : Math.max(...times)
}

/**
 * The outcome of a started game, from the engine's `winners` (plan 4.2). A
 * `completed` game with one winner is `decided` (`loser` is set when exactly two
 * seats played), with several top scorers a `tie`; End game and expiry have no
 * winner whatever the scores were.
 */
export function computeOutcome(game: GameState, reason: MatchReason): RoomOutcome {
  const scores = game.players.map((player) => player.score)
  if (reason === 'completed') {
    const winners = [...game.winners]
    if (winners.length === 1) {
      const winner = winners[0] as number
      const loser = scores.length === 2 ? (winner === 0 ? 1 : 0) : null
      return { reason, result: 'decided', winner, loser, scores, winners }
    }
    if (winners.length > 1) return { reason, result: 'tie', winner: null, loser: null, scores, winners }
  }
  return { reason, result: 'no_winner', winner: null, loser: null, scores, winners: [] }
}
