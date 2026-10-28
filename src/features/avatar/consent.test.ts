import { describe, expect, test } from 'bun:test'
import { CONSENT_VERSION, NO_CONSENT, consentMissing, consentReady, isAgeAffirmed, toggleTick } from './consent'

describe('consent gating', () => {
  test('nothing is pre-ticked', () => {
    expect(NO_CONSENT).toEqual({ photo: false, age: false })
    expect(consentReady(NO_CONSENT, false)).toBe(false)
  })
  test('the photo consent alone is not enough without 18+', () => {
    const ticks = toggleTick(NO_CONSENT, 'photo', true)
    expect(consentReady(ticks, false)).toBe(false)
    expect(consentMissing(ticks, false)).toEqual(['age'])
  })
  test('the 18+ tick alone is not enough without the photo consent', () => {
    const ticks = toggleTick(NO_CONSENT, 'age', true)
    expect(consentReady(ticks, false)).toBe(false)
    expect(consentMissing(ticks, false)).toEqual(['photo'])
  })
  test('both ticks make it ready', () => {
    const ticks = toggleTick(toggleTick(NO_CONSENT, 'photo', true), 'age', true)
    expect(consentReady(ticks, false)).toBe(true)
    expect(consentMissing(ticks, false)).toEqual([])
  })
  test('an earlier 18+ affirmation stands in for the age tick but never for the photo consent', () => {
    expect(consentReady(NO_CONSENT, true)).toBe(false)
    expect(consentReady(toggleTick(NO_CONSENT, 'photo', true), true)).toBe(true)
    expect(consentMissing(NO_CONSENT, true)).toEqual(['photo'])
  })
  test('untick takes consent back', () => {
    const ticked = toggleTick(toggleTick(NO_CONSENT, 'photo', true), 'age', true)
    expect(consentReady(toggleTick(ticked, 'photo', false), false)).toBe(false)
  })
  test('age is known from the profile time or from the device', () => {
    expect(isAgeAffirmed(null, false)).toBe(false)
    expect(isAgeAffirmed(undefined, false)).toBe(false)
    expect(isAgeAffirmed(1_700_000_000_000, false)).toBe(true)
    expect(isAgeAffirmed(null, true)).toBe(true)
  })
  test('the consent version is the one the server requires', () => {
    expect(CONSENT_VERSION).toBe('v1')
  })
})
