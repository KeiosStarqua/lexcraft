import { sanitizeNickname } from '@/core'

/**
 * What the nickname field shows (plan unit A4). A nickname the player typed on
 * this page always wins and is never overwritten, even when the profile loads
 * late. Otherwise a signed-in player's profile nickname is offered, and a guest
 * (or a signed-in player whose profile has no usable nickname) gets the
 * nickname remembered from the last room.
 */
export function nicknameFieldValue(input: {
  /** What the player typed on this page; `null` = has not touched the field. */
  readonly typed: string | null
  /** The nickname remembered from the last join. */
  readonly stored: string | null
  /** The profile nickname of a signed-in player, `null` for a guest or while loading. */
  readonly profileNickname: string | null
}): string {
  if (input.typed !== null) return input.typed
  const fromProfile = input.profileNickname === null ? null : sanitizeNickname(input.profileNickname)
  return fromProfile ?? input.stored ?? ''
}
