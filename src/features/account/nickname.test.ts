import { describe, expect, test } from 'bun:test'
import { MAX_NICKNAME_LENGTH } from '@/core'
import { NICKNAME_KEY } from '@/features/rooms/storage'
import { checkNickname, GUEST_NICKNAME_KEY, nicknameToOffer } from './nickname'

describe('checkNickname', () => {
  test('accepts and sanitises a new nickname', () => {
    expect(checkNickname('  Minh   Anh ', 'Khách')).toEqual({ ok: true, value: 'Minh Anh' })
  })
  test('empty or only control characters is empty', () => {
    expect(checkNickname('', 'Khách')).toEqual({ ok: false, problem: 'empty' })
    expect(checkNickname('   \u200b\n ', 'Khách')).toEqual({ ok: false, problem: 'empty' })
  })
  test('more than the limit is too long (counted in code points)', () => {
    expect(checkNickname('a'.repeat(MAX_NICKNAME_LENGTH), 'x')).toEqual({ ok: true, value: 'a'.repeat(MAX_NICKNAME_LENGTH) })
    expect(checkNickname('a'.repeat(MAX_NICKNAME_LENGTH + 1), 'x')).toEqual({ ok: false, problem: 'too-long' })
    expect(checkNickname('😀'.repeat(MAX_NICKNAME_LENGTH), 'x').ok).toBe(true)
  })
  test('the saved nickname again is unchanged', () => {
    expect(checkNickname(' Minh ', 'Minh')).toEqual({ ok: false, problem: 'unchanged' })
  })
  test('Vietnamese diacritics are normalised (NFC) and kept', () => {
    const decomposed = 'Nguye\u0302\u0303n'
    expect(checkNickname(decomposed, 'x')).toEqual({ ok: true, value: 'Nguyễn' })
  })
})

describe('nicknameToOffer', () => {
  test('offers a different guest nickname once', () => {
    expect(nicknameToOffer('Lan', 'Khách', false)).toBe('Lan')
  })
  test('nothing when answered, missing, empty or equal', () => {
    expect(nicknameToOffer('Lan', 'Khách', true)).toBeNull()
    expect(nicknameToOffer(null, 'Khách', false)).toBeNull()
    expect(nicknameToOffer('  ', 'Khách', false)).toBeNull()
    expect(nicknameToOffer('Lan', 'Lan', false)).toBeNull()
  })
})

test('the guest nickname key matches the rooms storage key', () => {
  expect(GUEST_NICKNAME_KEY).toBe(NICKNAME_KEY)
})
