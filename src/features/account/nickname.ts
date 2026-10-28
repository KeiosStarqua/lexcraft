import { MAX_NICKNAME_LENGTH, sanitizeNickname } from '@/core'

export type NicknameProblem = 'empty' | 'too-long' | 'unchanged'

export type NicknameCheck =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly problem: NicknameProblem }

/**
 * Checks a nickname typed on `/account` with the same sanitiser the server and
 * rooms use. `current` is the saved nickname: saving the same text is a no-op.
 */
export function checkNickname(input: string, current: string): NicknameCheck {
  const value = sanitizeNickname(input)
  if (value === null) return { ok: false, problem: 'empty' }
  if (Array.from(input.normalize('NFC').replace(/\s+/gu, ' ').trim()).length > MAX_NICKNAME_LENGTH) {
    return { ok: false, problem: 'too-long' }
  }
  if (value === current) return { ok: false, problem: 'unchanged' }
  return { ok: true, value }
}

/** Key rooms uses for the guest nickname (`features/rooms/storage.ts`; a test pins the two together). */
export const GUEST_NICKNAME_KEY = 'lexcraft.rooms.nickname'
/** Set once the guest-nickname offer was answered on this device. */
export const NICKNAME_OFFER_DONE_KEY = 'lexcraft.account.nickname-offer'

/** The guest nickname worth offering as the profile nickname, or `null` (plan 4.1: offered once). */
export function nicknameToOffer(guestNickname: string | null, profileNickname: string, alreadyAnswered: boolean): string | null {
  if (alreadyAnswered || guestNickname === null) return null
  const guest = sanitizeNickname(guestNickname)
  return guest !== null && guest !== profileNickname ? guest : null
}
