import { describe, expect, test } from 'bun:test'
import type { Profile } from '@/core'
import { deriveSessionState } from './session-state'

const profile: Profile = { userId: 'u1', nickname: 'Minh', avatarId: null, ageAffirmedAt: null, updatedAt: 1 }

describe('deriveSessionState', () => {
  test('pending without data is loading', () => {
    expect(deriveSessionState({ isPending: true, data: undefined })).toEqual({ status: 'loading' })
  })
  test('a 401 is a guest with the service up', () => {
    expect(deriveSessionState({ isPending: false, data: { kind: 'guest' } })).toEqual({ status: 'guest', serviceDown: false })
  })
  test('a profile is signed in', () => {
    expect(deriveSessionState({ isPending: false, data: { kind: 'signed-in', profile } })).toEqual({ status: 'signed-in', profile })
  })
  test('service down is a guest that knows the service is down', () => {
    expect(deriveSessionState({ isPending: false, data: { kind: 'down' } })).toEqual({ status: 'guest', serviceDown: true })
  })
  test('a failed query with no data is a guest, never an error', () => {
    expect(deriveSessionState({ isPending: false, data: undefined })).toEqual({ status: 'guest', serviceDown: true })
  })
})
