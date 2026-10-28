import { describe, expect, test } from 'bun:test'
import { initialNickname, isProfile, parseProfileUpdate, type Profile } from '@/core'
import { AVATAR } from './account-helpers'

describe('initialNickname', () => {
  test('uses the sanitised given name', () => {
    expect(initialNickname('  Minh  ')).toBe('Minh')
    expect(initialNickname('Nguyễn Hoàng Anh Tuấn Kiệt')).toBe('Nguyễn Hoàng Anh')
  })

  test('falls back to Khách', () => {
    for (const none of [null, undefined, '', '   ', '\u0000\u200b']) expect(initialNickname(none)).toBe('Khách')
  })
})

describe('parseProfileUpdate', () => {
  test('sanitises the nickname', () => {
    expect(parseProfileUpdate({ nickname: '  An\u0000  ' })).toEqual({ ok: true, value: { nickname: 'An' } })
    expect(parseProfileUpdate({ nickname: 'x'.repeat(40) })).toEqual({ ok: true, value: { nickname: 'x'.repeat(16) } })
  })

  test('age affirmation can only be set', () => {
    expect(parseProfileUpdate({ ageAffirmed: true })).toEqual({ ok: true, value: { ageAffirmed: true } })
    expect(parseProfileUpdate({ ageAffirmed: false }).ok).toBe(false)
  })

  test('rejects empty, unknown and malformed bodies', () => {
    for (const bad of [{}, { nickname: '' }, { nickname: 5 }, { nickname: 'ok', avatarId: AVATAR }, { userId: 'x' }, null, [], 'x']) {
      expect(parseProfileUpdate(bad).ok).toBe(false)
    }
  })
})

describe('isProfile', () => {
  const profile = { userId: 'user_1', nickname: 'An', avatarId: AVATAR, ageAffirmedAt: null, updatedAt: 1_700_000_000_000 }
  test('accepts a well-formed profile', () => {
    expect(isProfile(profile satisfies Record<string, unknown>)).toBe(true)
    const typed: Profile | null = isProfile(profile) ? profile : null
    expect(typed).not.toBeNull()
    expect(isProfile({ ...profile, avatarId: null, ageAffirmedAt: 1_700_000_000_000 })).toBe(true)
  })

  test('rejects bad fields', () => {
    for (const bad of [
      { ...profile, userId: 'a b' },
      { ...profile, nickname: ' An' },
      { ...profile, nickname: '' },
      { ...profile, avatarId: 'short' },
      { ...profile, ageAffirmedAt: 0 },
      { ...profile, updatedAt: 1.5 },
      null,
      'x',
    ]) {
      expect(isProfile(bad)).toBe(false)
    }
  })
})
