import { errResult, okResult, type Result } from '../../schema/result'

/**
 * Scrabble-like settings (plan 5.3; Q5 to Q8 Proposed in DESIGN.md). All
 * numbers are data: nothing here is a Lexcraft rule.
 */
export interface ScrabbleLikeConfig {
  /** Points added when one play uses all 7 rack tiles; 0 disables (Q5: 50). */
  readonly fullRackBonus: number
  /** Exchange needs at least this many tiles in the bag (Q6: 7). */
  readonly exchangeMinBag: number
  /** Consecutive passes that end the game (an exchange or a play resets the count); `null` = one per player, a full round (Q7). */
  readonly maxScorelessTurns: number | null
  /** What the rack values do when the game ends (Q8: `standard`). */
  readonly endAdjustment: 'standard' | 'none'
}

export const DEFAULT_SCRABBLE_LIKE_CONFIG: ScrabbleLikeConfig = {
  fullRackBonus: 50,
  exchangeMinBag: 7,
  maxScorelessTurns: null,
  endAdjustment: 'standard',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isIntIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

/** Fills missing keys with the defaults; unknown keys and bad values are rejected, never thrown. */
export function parseScrabbleLikeConfig(input: unknown): Result<ScrabbleLikeConfig> {
  if (input === undefined || input === null) return okResult(DEFAULT_SCRABBLE_LIKE_CONFIG)
  if (!isRecord(input)) return errResult('Settings must be an object')
  const known = Object.keys(DEFAULT_SCRABBLE_LIKE_CONFIG)
  const unknown = Object.keys(input).find((key) => !known.includes(key))
  if (unknown !== undefined) return errResult(`Unknown setting: ${unknown}`)
  const merged = { ...DEFAULT_SCRABBLE_LIKE_CONFIG, ...input }
  if (!isIntIn(merged.fullRackBonus, 0, 1000)) return errResult('fullRackBonus must be a whole number from 0 to 1000')
  if (!isIntIn(merged.exchangeMinBag, 0, 100)) return errResult('exchangeMinBag must be a whole number from 0 to 100')
  if (merged.maxScorelessTurns !== null && !isIntIn(merged.maxScorelessTurns, 1, 100)) {
    return errResult('maxScorelessTurns must be null or a whole number from 1 to 100')
  }
  if (merged.endAdjustment !== 'standard' && merged.endAdjustment !== 'none') {
    return errResult('endAdjustment must be "standard" or "none"')
  }
  return okResult({
    fullRackBonus: merged.fullRackBonus,
    exchangeMinBag: merged.exchangeMinBag,
    maxScorelessTurns: merged.maxScorelessTurns,
    endAdjustment: merged.endAdjustment,
  })
}
