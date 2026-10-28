import { AVATAR_CONSENT_VERSION } from '@/core'

/**
 * Consent gating for the selfie (plan V2; research note section 7). Nothing
 * here touches the network: `job-runner.ts` asks `consentReady` before it calls
 * the upload, so a missing tick means no request at all. No box starts ticked;
 * the 18+ line is only a confirmation (no box) once it was affirmed earlier.
 */

/** Sent as `X-Selfie-Consent`; the server refuses without it. */
export const CONSENT_VERSION = AVATAR_CONSENT_VERSION

export interface ConsentTicks {
  /** "I agree to send this photo to Google (Gemini API)". Always starts `false`. */
  readonly photo: boolean
  /** "I am 18 or older". Starts `false` unless `ageAlreadyAffirmed`. */
  readonly age: boolean
}

export const NO_CONSENT: ConsentTicks = { photo: false, age: false }

export function toggleTick(ticks: ConsentTicks, which: keyof ConsentTicks, value: boolean): ConsentTicks {
  return { ...ticks, [which]: value }
}

/** `true` only when the photo consent is ticked and the age is affirmed now or before. */
export function consentReady(ticks: ConsentTicks, ageAlreadyAffirmed: boolean): boolean {
  return ticks.photo && (ticks.age || ageAlreadyAffirmed)
}

/** What blocks the Continue button, for the helper text. */
export function consentMissing(ticks: ConsentTicks, ageAlreadyAffirmed: boolean): readonly ('photo' | 'age')[] {
  const missing: ('photo' | 'age')[] = []
  if (!ticks.photo) missing.push('photo')
  if (!ticks.age && !ageAlreadyAffirmed) missing.push('age')
  return missing
}

/** The age affirmation is known from the profile (signed in) or from this device (guest). */
export function isAgeAffirmed(profileAffirmedAt: number | null | undefined, storedOnDevice: boolean): boolean {
  return (typeof profileAffirmedAt === 'number' && profileAffirmedAt > 0) || storedOnDevice
}

/** Device key for a guest's 18+ affirmation. A later unit that asks the same question (Friendly Bet) reads this key too. */
export const AGE_AFFIRMED_KEY = 'lexcraft.age18'

export function readAgeAffirmed(): boolean {
  try {
    return window.localStorage.getItem(AGE_AFFIRMED_KEY) !== null
  } catch {
    return false
  }
}

export function writeAgeAffirmed(): void {
  try {
    window.localStorage.setItem(AGE_AFFIRMED_KEY, String(Date.now()))
  } catch {
    // Private mode: the tick is asked again next time.
  }
}
