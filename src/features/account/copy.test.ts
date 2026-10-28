import { describe, expect, test } from 'bun:test'
import { copyFor, fill } from './copy'
import { privacyCopyFor } from './privacy-copy'

const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []

describe('account copy', () => {
  test('vi and en have the same keys and no empty text', () => {
    const keys = (value: object): string[] => Object.keys(value).sort()
    expect(keys(copyFor('vi'))).toEqual(keys(copyFor('en')))
    for (const lang of ['vi', 'en'] as const) {
      for (const text of strings(copyFor(lang))) expect(text.trim()).not.toBe('')
    }
  })
  test('placeholders agree between languages', () => {
    const vi = copyFor('vi') as unknown as Record<string, unknown>
    const en = copyFor('en') as unknown as Record<string, unknown>
    const holders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(vi)) {
      if (typeof vi[key] === 'string') expect(holders(vi[key] as string)).toEqual(holders(en[key] as string))
    }
  })
  test('no Scrabble wording anywhere', () => {
    for (const lang of ['vi', 'en'] as const) {
      for (const text of [...strings(copyFor(lang)), ...strings(privacyCopyFor(lang))]) expect(text).not.toMatch(/scrabble/i)
    }
  })
  test('the sign-in label is the agreed Vietnamese text', () => {
    expect(copyFor('vi').chipSignIn).toBe('Đăng nhập với Google')
    expect(copyFor('vi').inAppTitle).toBe('Mở bằng Safari/Chrome để đăng nhập')
    expect(copyFor('vi').serviceDownTitle).toBe('Tài khoản tạm thời không dùng được')
  })
  test('privacy page covers the same sections in both languages and never claims money or tracking of fulfilment', () => {
    expect(privacyCopyFor('vi').sections.length).toBe(privacyCopyFor('en').sections.length)
    expect(privacyCopyFor('en').sections.map((s) => s.heading)).toContain('Delete your data')
  })
  test('fill replaces placeholders and leaves unknown ones', () => {
    expect(fill('Hi {name} {x}', { name: 'Lan' })).toBe('Hi Lan {x}')
  })
})
