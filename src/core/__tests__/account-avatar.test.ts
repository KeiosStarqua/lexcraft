import { describe, expect, test } from 'bun:test'
import {
  avatarPath,
  AVATAR_ID_LENGTH,
  createAvatarDeleteKey,
  createAvatarId,
  isAvatarDeleteKey,
  isAvatarId,
  isAvatarStoredMime,
  parseAvatarUploadMime,
} from '@/core'
import { AVATAR } from './account-helpers'

describe('avatar id', () => {
  test('16 bytes make a 22-character canonical id', () => {
    const id = createAvatarId(Uint8Array.from({ length: 16 }, (_, i) => i))
    expect<string>(id).toBe(AVATAR)
    expect(id).toHaveLength(AVATAR_ID_LENGTH)
    expect(isAvatarId(id)).toBe(true)
    expect(isAvatarDeleteKey(createAvatarDeleteKey(new Uint8Array(16).fill(255)))).toBe(true)
  })

  test('refuses other byte lengths', () => {
    expect(() => createAvatarId(new Uint8Array(15))).toThrow(RangeError)
    expect(() => createAvatarId(new Uint8Array(17))).toThrow(RangeError)
  })

  test('accepts only the canonical 22-character spelling', () => {
    expect(isAvatarId(AVATAR)).toBe(true)
    expect(isAvatarId('AAAAAAAAAAAAAAAAAAAAAA')).toBe(true)
    // Last character with non-zero unused bits is a second spelling of another id.
    expect(isAvatarId('AAAAAAAAAAAAAAAAAAAAAB')).toBe(false)
    expect(isAvatarId(`${AVATAR}A`)).toBe(false)
    expect(isAvatarId(AVATAR.slice(1))).toBe(false)
    expect(isAvatarId('AAECAwQFBgcICQoLDA0OD+')).toBe(false)
    expect(isAvatarId('AAECAwQFBgcICQoLDA0OD=')).toBe(false)
    for (const value of [null, undefined, 22, {}, '', '../../etc/passwd']) expect(isAvatarId(value)).toBe(false)
  })

  test('public path', () => {
    expect(avatarPath(AVATAR as ReturnType<typeof createAvatarId>)).toBe(`/api/account/avatar/${AVATAR}.webp`)
  })
})

describe('mime allow-lists', () => {
  test('upload types', () => {
    expect(parseAvatarUploadMime('image/jpeg')).toBe('image/jpeg')
    expect(parseAvatarUploadMime('image/PNG')).toBe('image/png')
    expect(parseAvatarUploadMime('image/webp; charset=binary')).toBe('image/webp')
    for (const bad of ['image/gif', 'image/svg+xml', 'image/heic', 'text/html', 'application/octet-stream', '', null, undefined]) {
      expect(parseAvatarUploadMime(bad)).toBeNull()
    }
  })

  test('stored types', () => {
    expect(isAvatarStoredMime('image/webp')).toBe(true)
    expect(isAvatarStoredMime('image/jpeg')).toBe(true)
    expect(isAvatarStoredMime('image/png')).toBe(false)
    expect(isAvatarStoredMime(null)).toBe(false)
  })
})
