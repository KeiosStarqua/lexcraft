import { describe, expect, test } from 'bun:test'
import { privacyCopyFor } from '../account/privacy-copy'
import { DAILY_USER_TRIES, avatarCopyFor } from './copy'

const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []

const LANGS = ['vi', 'en'] as const

describe('avatar copy', () => {
  test('vi and en have the same keys and no empty text', () => {
    const shape = (value: unknown): unknown =>
      Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort().map(([k, v]) => [k, shape(v)])) : 'text'
    expect(shape(avatarCopyFor('vi'))).toEqual(shape(avatarCopyFor('en')))
    for (const lang of LANGS) for (const text of strings(avatarCopyFor(lang))) expect(text.trim()).not.toBe('')
  })
  test('placeholders agree between languages', () => {
    const vi = avatarCopyFor('vi') as unknown as Record<string, unknown>
    const en = avatarCopyFor('en') as unknown as Record<string, unknown>
    const holders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(vi)) if (typeof vi[key] === 'string') expect(holders(vi[key] as string)).toEqual(holders(en[key] as string))
  })
  test('the consent names Google and Gemini, 55 days, no training, not kept, 18+', () => {
    for (const lang of LANGS) {
      const copy = avatarCopyFor(lang)
      const points = copy.consentPoints.join(' ')
      expect(points).toMatch(/Google/)
      expect(points).toMatch(/Gemini/)
      expect(points).toMatch(/55/)
      expect(points).toMatch(/18/)
      expect(copy.consentPhotoLabel).toMatch(/Google/)
      expect(copy.consentPhotoLabel).toMatch(/Gemini/)
      expect(copy.cropSend).toMatch(/Google/)
    }
    expect(avatarCopyFor('vi').consentPoints.join(' ')).toMatch(/không lưu/)
    expect(avatarCopyFor('vi').consentPoints.join(' ')).toMatch(/huấn luyện/)
    expect(avatarCopyFor('en').consentPoints.join(' ')).toMatch(/does not keep your photo/)
    expect(avatarCopyFor('en').consentPoints.join(' ')).toMatch(/train/)
  })
  test('the daily quota matches the plan: 5 per account', () => {
    for (const lang of LANGS) {
      const copy = avatarCopyFor(lang)
      expect(copy.quotaNote).toContain(String(DAILY_USER_TRIES))
      expect(copy.quotaMessages.user).toContain(String(DAILY_USER_TRIES))
      expect(copy.consentPoints.join(' ')).toContain(String(DAILY_USER_TRIES))
    }
  })
  test('no money, payment or Scrabble wording', () => {
    for (const lang of LANGS) for (const text of strings(avatarCopyFor(lang))) expect(text).not.toMatch(/scrabble|cược tiền|payment|thanh toán|\bmoney\b|\bbet\b/i)
  })
  test('the privacy page says what the consent says: Google, Gemini, 55 days, no training, 18+', () => {
    for (const lang of LANGS) {
      const section = privacyCopyFor(lang).sections.find((s) => /selfie|ảnh chụp/i.test(s.heading))
      const text = section?.paragraphs.join(' ') ?? ''
      expect(text).toMatch(/Google/)
      expect(text).toMatch(/Gemini/)
      expect(text).toMatch(/55/)
      expect(text).toMatch(/18/)
    }
  })
})
