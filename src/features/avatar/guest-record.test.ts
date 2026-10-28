import { describe, expect, test } from 'bun:test'
import { createAvatarDeleteKey, createAvatarId } from '@/core'
import { parseGuestAvatar, serializeGuestAvatar } from './guest-record'

const id = createAvatarId(new Uint8Array(16).fill(7))
const key = createAvatarDeleteKey(new Uint8Array(16).fill(9))

describe('guest avatar record', () => {
  test('round-trips an avatar with its delete key', () => {
    expect(parseGuestAvatar(serializeGuestAvatar({ id, deleteKey: key }))).toEqual({ id, deleteKey: key })
  })
  test('a stock avatar has no key', () => {
    expect(parseGuestAvatar(serializeGuestAvatar({ id, deleteKey: null }))).toEqual({ id, deleteKey: null })
    expect(parseGuestAvatar(JSON.stringify({ id }))).toEqual({ id, deleteKey: null })
  })
  test('anything malformed is no record', () => {
    expect(parseGuestAvatar(null)).toBeNull()
    expect(parseGuestAvatar('')).toBeNull()
    expect(parseGuestAvatar('not json')).toBeNull()
    expect(parseGuestAvatar('[]')).toBeNull()
    expect(parseGuestAvatar(JSON.stringify({ id: 'short', deleteKey: null }))).toBeNull()
    expect(parseGuestAvatar(JSON.stringify({ id, deleteKey: 'bad key' }))).toBeNull()
    expect(parseGuestAvatar(JSON.stringify({ deleteKey: key }))).toBeNull()
  })
})
