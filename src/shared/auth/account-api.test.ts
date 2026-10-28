import { describe, expect, test } from 'bun:test'
import { deleteAccount, fetchAccountConfig, fetchSession, saveNickname, type FetchLike } from './account-api'
import { safeReturnPath } from './auth-client'

const profile = { userId: 'u1', nickname: 'Minh', avatarId: null, ageAffirmedAt: null, updatedAt: 5 }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const respond = (response: Response): FetchLike => async () => response
const failing: FetchLike = async () => {
  throw new TypeError('network')
}

describe('fetchSession', () => {
  test('200 with a profile is signed in', async () => {
    expect(await fetchSession(respond(json(profile)))).toEqual({ kind: 'signed-in', profile })
  })
  test('401 is a guest', async () => {
    expect(await fetchSession(respond(json({ error: { code: 'unauthorized', message: 'x' } }, 401)))).toEqual({ kind: 'guest' })
  })
  test('network failure, 5xx, 404 and an app-shell HTML answer mean the service is down', async () => {
    expect(await fetchSession(failing)).toEqual({ kind: 'down' })
    expect(await fetchSession(respond(new Response('bad gateway', { status: 502 })))).toEqual({ kind: 'down' })
    expect(await fetchSession(respond(new Response('nope', { status: 404 })))).toEqual({ kind: 'down' })
    const shell = new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })
    expect(await fetchSession(respond(shell))).toEqual({ kind: 'down' })
  })
  test('a 200 that is not a profile is down', async () => {
    expect(await fetchSession(respond(json({ hello: 'world' })))).toEqual({ kind: 'down' })
  })
})

describe('fetchAccountConfig', () => {
  test('reads google and avatarGeneration', async () => {
    expect(await fetchAccountConfig(respond(json({ google: false, avatarGeneration: false })))).toEqual({ google: false, avatarGeneration: false })
    expect(await fetchAccountConfig(respond(json({ google: true, avatarGeneration: true })))).toEqual({ google: true, avatarGeneration: true })
  })
  test('null when down or malformed', async () => {
    expect(await fetchAccountConfig(failing)).toBeNull()
    expect(await fetchAccountConfig(respond(json({ google: 'yes' })))).toBeNull()
    expect(await fetchAccountConfig(respond(new Response('x', { status: 500 })))).toBeNull()
  })
})

describe('mutations', () => {
  test('saveNickname returns the stored profile and sends only the nickname', async () => {
    let seen: { url: string; init?: RequestInit } | null = null
    const fetchImpl: FetchLike = async (url, init) => {
      seen = { url, init }
      return json({ ...profile, nickname: 'Lan' })
    }
    const result = await saveNickname('Lan', fetchImpl)
    expect(result).toEqual({ ok: true, value: { ...profile, nickname: 'Lan' } })
    expect(seen).not.toBeNull()
    expect((seen as unknown as { init: RequestInit }).init.method).toBe('PUT')
    expect((seen as unknown as { init: RequestInit }).init.body).toBe('{"nickname":"Lan"}')
  })
  test('saveNickname maps statuses to reasons', async () => {
    expect(await saveNickname('x', respond(json({}, 400)))).toEqual({ ok: false, reason: 'invalid' })
    expect(await saveNickname('x', respond(json({}, 401)))).toEqual({ ok: false, reason: 'signed-out' })
    expect(await saveNickname('x', respond(json({}, 500)))).toEqual({ ok: false, reason: 'down' })
    expect(await saveNickname('x', failing)).toEqual({ ok: false, reason: 'down' })
  })
  test('deleteAccount', async () => {
    expect(await deleteAccount(respond(json({ deleted: true })))).toEqual({ ok: true, value: true })
    expect(await deleteAccount(respond(json({}, 500)))).toEqual({ ok: false, reason: 'down' })
    expect(await deleteAccount(failing)).toEqual({ ok: false, reason: 'down' })
  })
})

describe('safeReturnPath', () => {
  test('keeps in-app paths and rejects anything else', () => {
    expect(safeReturnPath('/account')).toBe('/account')
    expect(safeReturnPath('/rooms?venue=beer-house&table=T07')).toBe('/rooms?venue=beer-house&table=T07')
    expect(safeReturnPath('https://evil.example')).toBe('/')
    expect(safeReturnPath('//evil.example')).toBe('/')
    expect(safeReturnPath('/\\evil.example')).toBe('/')
  })
})
