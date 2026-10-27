import { describe, expect, test } from 'bun:test'
import { createMemoryStore, createRoomsStorage, LAST_KEY, NICKNAME_KEY, tokenKey } from './storage'

function fresh() {
  const local = createMemoryStore()
  const session = createMemoryStore()
  return { local, session, storage: createRoomsStorage(local, session) }
}

describe('rooms storage', () => {
  test('keys live under lexcraft.rooms.*', () => {
    expect(NICKNAME_KEY.startsWith('lexcraft.rooms.')).toBe(true)
    expect(LAST_KEY.startsWith('lexcraft.rooms.')).toBe(true)
    expect(tokenKey('K7QM').startsWith('lexcraft.rooms.')).toBe(true)
  })

  test('nickname round trip', () => {
    const { storage } = fresh()
    expect(storage.nickname.get()).toBeNull()
    storage.nickname.set('An')
    expect(storage.nickname.get()).toBe('An')
  })

  test('one token per room, cleared on its own', () => {
    const { storage } = fresh()
    storage.token.set('K7QM', 'abc')
    storage.token.set('ZZZZ', 'def')
    storage.token.clear('K7QM')
    expect(storage.token.get('K7QM')).toBeNull()
    expect(storage.token.get('ZZZZ')).toBe('def')
  })

  test('last room survives and a damaged value reads as none', () => {
    const { storage, local } = fresh()
    storage.last.set({ code: 'K7QM', venue: 'beer-house', table: 'T07' })
    expect(storage.last.get()).toEqual({ code: 'K7QM', venue: 'beer-house', table: 'T07' })
    local.setItem(LAST_KEY, '{nope')
    expect(storage.last.get()).toBeNull()
    local.setItem(LAST_KEY, JSON.stringify({ code: 5 }))
    expect(storage.last.get()).toBeNull()
  })

  test('join intent is per tab (session storage)', () => {
    const { storage, local } = fresh()
    expect(storage.intent.has('K7QM')).toBe(false)
    storage.intent.mark('K7QM')
    expect(storage.intent.has('K7QM')).toBe(true)
    expect(local.getItem('lexcraft.rooms.join.K7QM')).toBeNull()
  })
})
