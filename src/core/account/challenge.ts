import { errResult, okResult, type Result } from '../schema/result'
import { CHALLENGE_MODES, FRIENDLY_BET_SEATS, MAX_REWARD_DESCRIPTION_LENGTH } from './constants'

/**
 * Friendly / Friendly Bet (plan 4.2). A challenge is room administration: a
 * recorded social agreement, never a Lexcraft rule and never money. Shared by
 * core rooms (F1) and the account match-record validator, so both sanitise the
 * description the same way.
 */

export type ChallengeMode = (typeof CHALLENGE_MODES)[number]

export function isChallengeMode(value: unknown): value is ChallengeMode {
  return typeof value === 'string' && (CHALLENGE_MODES as readonly string[]).includes(value)
}

/** Format and other invisible characters, line/paragraph separators, lone surrogates. */
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u

/**
 * Cleans a free-text reward description: NFC, whitespace runs (spaces, tabs,
 * line breaks) collapse to one space, trimmed, capped at 80 code points. Any
 * other control, format or separator character (bidi marks, zero-width
 * characters, NUL) rejects the text instead of being dropped silently. An
 * empty result is an error. Idempotent on its own output.
 */
export function sanitizeRewardDescription(input: unknown): Result<string> {
  if (typeof input !== 'string') return errResult('The agreement must be text')
  const collapsed = input.normalize('NFC').replace(/\s+/gu, ' ').trim()
  if (FORBIDDEN.test(collapsed)) return errResult('The agreement contains characters that are not allowed')
  const capped = Array.from(collapsed).slice(0, MAX_REWARD_DESCRIPTION_LENGTH).join('').trim()
  return capped.length > 0 ? okResult(capped) : errResult('Describe the agreement in a few words')
}

/** What a room carries: plain Friendly has no description, Friendly Bet always has one. */
export type Challenge =
  | { readonly mode: 'friendly' }
  | { readonly mode: 'friendly-bet'; readonly description: string }

export const FRIENDLY: Challenge = { mode: 'friendly' }

/**
 * Checks an untrusted challenge. A Friendly Bet needs exactly two seats
 * (`FRIENDLY_BET_SEATS`, Q9) when `maxPlayers` is given. Unknown keys are rejected.
 */
export function parseChallenge(input: unknown, maxPlayers?: number): Result<Challenge> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return errResult('Challenge must be an object')
  const record = input as Record<string, unknown>
  if (!isChallengeMode(record.mode)) return errResult('Challenge mode is not supported')
  const keys = Object.keys(record).sort().join(',')
  if (record.mode === 'friendly') {
    return keys === 'mode' ? okResult(FRIENDLY) : errResult('A friendly game carries no agreement')
  }
  if (keys !== 'description,mode') return errResult('A Friendly Bet needs a description and nothing else')
  if (maxPlayers !== undefined && maxPlayers !== FRIENDLY_BET_SEATS) {
    return errResult('A Friendly Bet is for exactly two players')
  }
  const description = sanitizeRewardDescription(record.description)
  if (!description.ok) return description
  if (description.value !== record.description) return errResult('The agreement is not in its cleaned form')
  return okResult({ mode: 'friendly-bet', description: description.value })
}
