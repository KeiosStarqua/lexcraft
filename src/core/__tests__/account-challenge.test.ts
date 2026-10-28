import { describe, expect, test } from 'bun:test'
import {
  FRIENDLY,
  isChallengeMode,
  MAX_REWARD_DESCRIPTION_LENGTH,
  parseChallenge,
  sanitizeRewardDescription,
} from '@/core'

const clean = (input: unknown) => {
  const result = sanitizeRewardDescription(input)
  return result.ok ? result.value : `ERR:${result.error}`
}

describe('sanitizeRewardDescription', () => {
  test('keeps ordinary text, trims and collapses whitespace', () => {
    expect(clean('Người thua mời người thắng một ly bia')).toBe('Người thua mời người thắng một ly bia')
    expect(clean('  loser   treats \t winner  ')).toBe('loser treats winner')
    expect(clean('one\ntwo\r\nthree')).toBe('one two three')
  })

  test('normalises to NFC', () => {
    const decomposed = 'e\u0302'
    expect(clean(decomposed)).toBe('\u00ea')
  })

  test('rejects control, format and separator characters', () => {
    for (const bad of ['a\u0000b', 'a\u0007b', 'a\u202eb', 'a\u200bb', 'a\u200db', 'a\u0085b', 'a\u2066b', 'a\ud800b']) {
      expect(clean(bad)).toStartWith('ERR:')
    }
  })

  test('whitespace-like separators (U+2028, U+00A0, BOM) collapse rather than reject', () => {
    expect(clean('a\u2028b')).toBe('a b')
    expect(clean('a\u00a0\u00a0b')).toBe('a b')
    expect(clean('a\ufeffb')).toBe('a b')
  })

  test('caps at 80 code points, not UTF-16 units', () => {
    expect(MAX_REWARD_DESCRIPTION_LENGTH).toBe(80)
    expect(clean('a'.repeat(200))).toHaveLength(80)
    const emoji = clean('🍺'.repeat(100))
    expect(Array.from(emoji)).toHaveLength(80)
    expect(emoji).toHaveLength(160)
    // A cap that lands after a space does not leave trailing whitespace.
    const text = `${'a'.repeat(79)} b`
    expect(clean(text)).toBe('a'.repeat(79))
  })

  test('rejects empty and non-string input', () => {
    for (const bad of ['', '   ', '\n\t', null, undefined, 3, {}, []]) expect(clean(bad)).toStartWith('ERR:')
  })

  test('is idempotent', () => {
    for (const text of ['  hi   there ', 'e\u0302 x', '🍺'.repeat(90)]) {
      const once = clean(text)
      expect(clean(once)).toBe(once)
    }
  })
})

describe('parseChallenge', () => {
  test('modes', () => {
    expect(isChallengeMode('friendly')).toBe(true)
    expect(isChallengeMode('friendly-bet')).toBe(true)
    expect(isChallengeMode('bet')).toBe(false)
    expect(isChallengeMode(null)).toBe(false)
  })

  test('plain friendly carries nothing else', () => {
    expect(parseChallenge({ mode: 'friendly' })).toEqual({ ok: true, value: FRIENDLY })
    expect(parseChallenge({ mode: 'friendly', description: 'x' }).ok).toBe(false)
  })

  test('friendly bet needs a clean description and exactly two seats', () => {
    const bet = { mode: 'friendly-bet' as const, description: 'Loser treats winner to a tea' }
    expect(parseChallenge(bet)).toEqual({ ok: true, value: bet })
    expect(parseChallenge(bet, 2).ok).toBe(true)
    expect(parseChallenge(bet, 3).ok).toBe(false)
    expect(parseChallenge(bet, 4).ok).toBe(false)
    expect(parseChallenge({ mode: 'friendly-bet' }).ok).toBe(false)
    expect(parseChallenge({ mode: 'friendly-bet', description: '' }).ok).toBe(false)
    expect(parseChallenge({ mode: 'friendly-bet', description: ' padded ' }).ok).toBe(false)
    expect(parseChallenge({ mode: 'friendly-bet', description: 'a'.repeat(81) }).ok).toBe(false)
    expect(parseChallenge({ mode: 'friendly-bet', description: 'ok', amount: 5 }).ok).toBe(false)
  })

  test('rejects non-objects and unknown modes', () => {
    for (const bad of [null, undefined, 'friendly', [], 7, { mode: 'gamble' }, {}]) expect(parseChallenge(bad).ok).toBe(false)
  })
})
