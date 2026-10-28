import { sanitizeNickname } from '../rooms/nickname'
import { errResult, okResult, type Result } from '../schema/result'
import { isAvatarId, type AvatarId } from './avatar'
import { DEFAULT_PROFILE_NICKNAME, USER_ID_PATTERN } from './constants'

/**
 * Profile of a signed-in customer (plan 4.1): what the server keeps across
 * visits. The Google name, email and avatar URL stay inside Better Auth and
 * never appear here.
 */
export interface Profile {
  readonly userId: string
  /** Same rules as a room nickname (1..16, NFC, no control characters). */
  readonly nickname: string
  readonly avatarId: AvatarId | null
  /** Epoch ms when the player ticked "18 or older"; `null` before. */
  readonly ageAffirmedAt: number | null
  /** Epoch ms of the last change. */
  readonly updatedAt: number
}

/** Body of `PUT /api/account/profile`: only the given fields change. */
export interface ProfileUpdate {
  readonly nickname?: string
  /** Only `true` is accepted: an affirmation is never withdrawn through the API. */
  readonly ageAffirmed?: true
}

/** First-sign-in nickname: the Google given name, sanitised, else "Khách". */
export function initialNickname(givenName: string | null | undefined): string {
  return (givenName ? sanitizeNickname(givenName) : null) ?? DEFAULT_PROFILE_NICKNAME
}

/** Validates an untrusted `PUT /profile` body; the nickname comes back sanitised. */
export function parseProfileUpdate(input: unknown): Result<ProfileUpdate> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return errResult('Profile update must be an object')
  const record = input as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (key !== 'nickname' && key !== 'ageAffirmed') return errResult(`Unknown field: ${key}`)
  }
  const update: { nickname?: string; ageAffirmed?: true } = {}
  if ('nickname' in record) {
    const nickname = typeof record.nickname === 'string' ? sanitizeNickname(record.nickname) : null
    if (nickname === null) return errResult('Nickname must be 1 to 16 characters')
    update.nickname = nickname
  }
  if ('ageAffirmed' in record) {
    if (record.ageAffirmed !== true) return errResult('ageAffirmed can only be true')
    update.ageAffirmed = true
  }
  if (Object.keys(update).length === 0) return errResult('Nothing to update')
  return okResult(update)
}

/** Checks a profile read back from storage or the wire. */
export function isProfile(value: unknown): value is Profile {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return (
    typeof p.userId === 'string' &&
    USER_ID_PATTERN.test(p.userId) &&
    typeof p.nickname === 'string' &&
    sanitizeNickname(p.nickname) === p.nickname &&
    (p.avatarId === null || isAvatarId(p.avatarId)) &&
    (p.ageAffirmedAt === null || (Number.isSafeInteger(p.ageAffirmedAt) && (p.ageAffirmedAt as number) > 0)) &&
    Number.isSafeInteger(p.updatedAt)
  )
}
