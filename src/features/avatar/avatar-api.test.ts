import { describe, expect, test } from 'bun:test'
import { createAvatarDeleteKey, createAvatarId, type AvatarJob } from '@/core'
import { affirmAge, attachAvatar, deleteAvatar, detachAvatar, fetchAvatarJob, fetchStockAvatars, uploadSelfie } from './avatar-api'

const id = createAvatarId(new Uint8Array(16).fill(1))
const key = createAvatarDeleteKey(new Uint8Array(16).fill(2))
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const profile = { userId: 'u1', nickname: 'Minh', avatarId: id, ageAffirmedAt: null, updatedAt: 1 }
const image = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })

function recorder(response: Response | Error) {
  const seen: { url: string; init?: RequestInit }[] = []
  const fetchImpl = async (url: string, init?: RequestInit) => {
    seen.push({ url, init })
    if (response instanceof Error) throw response
    return response.clone()
  }
  return { seen, fetchImpl }
}

describe('uploadSelfie', () => {
  test('posts the raw image with the consent header and returns the job', async () => {
    const { seen, fetchImpl } = recorder(json({ jobId: 'j1', deleteKey: key }, 202))
    expect(await uploadSelfie(image, fetchImpl)).toEqual({ ok: true, jobId: 'j1', deleteKey: key })
    expect(seen[0]?.url).toBe('/api/account/avatar')
    expect(seen[0]?.init?.method).toBe('POST')
    expect(seen[0]?.init?.body).toBe(image)
    expect(seen[0]?.init?.headers).toEqual({ 'content-type': 'image/jpeg', 'x-selfie-consent': 'v1' })
  })
  test('a signed-in upload has no delete key', async () => {
    const { fetchImpl } = recorder(json({ jobId: 'j1', deleteKey: null }, 202))
    expect(await uploadSelfie(image, fetchImpl)).toEqual({ ok: true, jobId: 'j1', deleteKey: null })
  })
  test('a malformed accept answer is an error', async () => {
    expect(await uploadSelfie(image, recorder(json({ jobId: '' }, 202)).fetchImpl)).toEqual({ ok: false, kind: 'error' })
    expect(await uploadSelfie(image, recorder(json({ jobId: 'j', deleteKey: 'bad' }, 202)).fetchImpl)).toEqual({ ok: false, kind: 'error' })
  })
  test('429 is quota with the scope from the header (user by default)', async () => {
    const guest = recorder(json({ error: { code: 'quota-exceeded', message: 'x' } }, 429, { 'x-avatar-quota': 'guest' }))
    expect(await uploadSelfie(image, guest.fetchImpl)).toEqual({ ok: false, kind: 'quota', scope: 'guest' })
    const plain = recorder(json({}, 429))
    expect(await uploadSelfie(image, plain.fetchImpl)).toEqual({ ok: false, kind: 'quota', scope: 'user' })
  })
  test('503 is unavailable, or busy when the server asks to wait', async () => {
    expect(await uploadSelfie(image, recorder(json({}, 503)).fetchImpl)).toEqual({ ok: false, kind: 'unavailable' })
    expect(await uploadSelfie(image, recorder(json({}, 503, { 'retry-after': '30' })).fetchImpl)).toEqual({ ok: false, kind: 'busy' })
  })
  test('400 consent-required, other 400 and 415 are told apart; a network error is offline', async () => {
    expect(await uploadSelfie(image, recorder(json({ error: { code: 'consent-required' } }, 400)).fetchImpl)).toEqual({ ok: false, kind: 'consent' })
    expect(await uploadSelfie(image, recorder(json({ error: { code: 'bad-request' } }, 400)).fetchImpl)).toEqual({ ok: false, kind: 'invalid' })
    expect(await uploadSelfie(image, recorder(json({}, 415)).fetchImpl)).toEqual({ ok: false, kind: 'invalid' })
    expect(await uploadSelfie(image, recorder(new TypeError('Failed to fetch')).fetchImpl)).toEqual({ ok: false, kind: 'offline' })
    expect(await uploadSelfie(image, recorder(json({}, 500)).fetchImpl)).toEqual({ ok: false, kind: 'error' })
  })
})

describe('fetchAvatarJob', () => {
  test('reads a job', async () => {
    const job: AvatarJob = { status: 'ready', avatarId: id, message: null, quota: 'ok' }
    const { seen, fetchImpl } = recorder(json(job))
    expect(await fetchAvatarJob('a b', fetchImpl)).toEqual({ ok: true, job })
    expect(seen[0]?.url).toBe('/api/account/avatar/jobs/a%20b')
  })
  test('404 is gone, a network error is offline, junk is an error', async () => {
    expect(await fetchAvatarJob('j', recorder(json({}, 404)).fetchImpl)).toEqual({ ok: false, kind: 'gone' })
    expect(await fetchAvatarJob('j', recorder(new TypeError('x')).fetchImpl)).toEqual({ ok: false, kind: 'offline' })
    expect(await fetchAvatarJob('j', recorder(json({ status: 'weird' })).fetchImpl)).toEqual({ ok: false, kind: 'error' })
    expect(await fetchAvatarJob('j', recorder(json({}, 500)).fetchImpl)).toEqual({ ok: false, kind: 'error' })
  })
})

describe('stock, attach, detach, delete, age', () => {
  test('stock list keeps valid ids only; failure is null', async () => {
    expect(await fetchStockAvatars(recorder(json({ avatars: [id, 'nope'] })).fetchImpl)).toEqual([id])
    expect(await fetchStockAvatars(recorder(json({}, 503)).fetchImpl)).toBeNull()
    expect(await fetchStockAvatars(recorder(new TypeError('x')).fetchImpl)).toBeNull()
    expect(await fetchStockAvatars(recorder(json({ avatars: 'x' })).fetchImpl)).toBeNull()
  })
  test('attach sends the key only when there is one', async () => {
    const withKey = recorder(json(profile))
    expect(await attachAvatar(id, key, withKey.fetchImpl)).toEqual({ ok: true, value: profile })
    expect(JSON.parse(String(withKey.seen[0]?.init?.body))).toEqual({ avatarId: id, deleteKey: key })
    const stock = recorder(json(profile))
    await attachAvatar(id, null, stock.fetchImpl)
    expect(JSON.parse(String(stock.seen[0]?.init?.body))).toEqual({ avatarId: id })
    expect(stock.seen[0]?.url).toBe('/api/account/profile/avatar')
    expect(stock.seen[0]?.init?.method).toBe('PUT')
  })
  test('attach failures map to reasons', async () => {
    expect(await attachAvatar(id, null, recorder(json({}, 401)).fetchImpl)).toEqual({ ok: false, reason: 'signed-out' })
    expect(await attachAvatar(id, null, recorder(json({}, 403)).fetchImpl)).toEqual({ ok: false, reason: 'forbidden' })
    expect(await attachAvatar(id, null, recorder(json({}, 404)).fetchImpl)).toEqual({ ok: false, reason: 'invalid' })
    expect(await attachAvatar(id, null, recorder(new TypeError('x')).fetchImpl)).toEqual({ ok: false, reason: 'down' })
  })
  test('detach sends avatarId null', async () => {
    const { seen, fetchImpl } = recorder(json({ ...profile, avatarId: null }))
    expect((await detachAvatar(fetchImpl)).ok).toBe(true)
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({ avatarId: null })
  })
  test('delete sends the guest key, or an empty body for a signed-in owner', async () => {
    const guest = recorder(json({ deleted: true }))
    expect(await deleteAvatar(id, key, guest.fetchImpl)).toEqual({ ok: true, value: true })
    expect(guest.seen[0]?.url).toBe(`/api/account/avatar/${id}`)
    expect(guest.seen[0]?.init?.method).toBe('DELETE')
    expect(JSON.parse(String(guest.seen[0]?.init?.body))).toEqual({ deleteKey: key })
    const owner = recorder(json({ deleted: true }))
    await deleteAvatar(id, null, owner.fetchImpl)
    expect(JSON.parse(String(owner.seen[0]?.init?.body))).toEqual({})
    expect(await deleteAvatar(id, null, recorder(json({}, 403)).fetchImpl)).toEqual({ ok: false, reason: 'forbidden' })
  })
  test('affirming 18+ sends only ageAffirmed:true', async () => {
    const { seen, fetchImpl } = recorder(json({ ...profile, ageAffirmedAt: 5 }))
    expect((await affirmAge(fetchImpl)).ok).toBe(true)
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({ ageAffirmed: true })
    expect(await affirmAge(recorder(json({}, 401)).fetchImpl)).toEqual({ ok: false, reason: 'signed-out' })
  })
})
