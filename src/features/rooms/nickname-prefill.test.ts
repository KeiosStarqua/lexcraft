import { describe, expect, test } from 'bun:test'
import { nicknameFieldValue } from './nickname-prefill'

describe('nicknameFieldValue', () => {
  test('a guest sees the remembered nickname, or nothing', () => {
    expect(nicknameFieldValue({ typed: null, stored: 'Bob', profileNickname: null })).toBe('Bob')
    expect(nicknameFieldValue({ typed: null, stored: null, profileNickname: null })).toBe('')
  })

  test('a signed-in player is offered the profile nickname', () => {
    expect(nicknameFieldValue({ typed: null, stored: 'Bob', profileNickname: 'Minh' })).toBe('Minh')
    expect(nicknameFieldValue({ typed: null, stored: null, profileNickname: 'Minh' })).toBe('Minh')
  })

  test('a typed nickname is never overwritten, not even when the profile arrives later', () => {
    // First render: no profile yet, the player starts typing.
    expect(nicknameFieldValue({ typed: 'Kh', stored: null, profileNickname: null })).toBe('Kh')
    // The profile loads while they type: the field is theirs.
    expect(nicknameFieldValue({ typed: 'Khoa', stored: 'Bob', profileNickname: 'Minh' })).toBe('Khoa')
  })

  test('clearing the field is also typing: it stays empty', () => {
    expect(nicknameFieldValue({ typed: '', stored: 'Bob', profileNickname: 'Minh' })).toBe('')
  })

  test('an unusable profile nickname falls back to the remembered one', () => {
    expect(nicknameFieldValue({ typed: null, stored: 'Bob', profileNickname: '   ' })).toBe('Bob')
  })

  test('a long profile nickname is trimmed to what a room accepts', () => {
    const value = nicknameFieldValue({ typed: null, stored: null, profileNickname: 'A very long profile nickname indeed' })
    expect(value.length).toBeLessThanOrEqual(16)
    expect(value.length).toBeGreaterThan(0)
  })
})
