import { describe, expect, test } from 'bun:test'
import { affirmAgeOnProfile, createRoomRequest, fetchRoomTicket } from './api'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('fetchRoomTicket', () => {
  test('a signed-in answer is the ticket; the request is a same-origin POST with the cookie', async () => {
    let seen: { input: string; init?: RequestInit } | null = null
    const result = await fetchRoomTicket(async (input, init) => {
      seen = { input, init }
      return json({ ticket: 'v1.a.b', expiresAt: 1 })
    })
    expect(result).toEqual({ kind: 'ticket', ticket: 'v1.a.b' })
    expect(seen).toMatchObject({ input: '/api/account/ticket', init: { method: 'POST', credentials: 'same-origin' } })
  })

  test('401 is a guest, not an error', async () => {
    expect(await fetchRoomTicket(async () => json({ error: { code: 'unauthorized' } }, 401))).toEqual({ kind: 'guest' })
  })

  test.each([
    ['503 (ticket secret not configured)', () => json({}, 503)],
    ['500', () => json({}, 500)],
    ['the app shell answered instead of the service', () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['a body without a ticket', () => json({ nope: true })],
    ['an empty ticket', () => json({ ticket: '' })],
  ])('%s is a failure', async (_name, make) => {
    expect(await fetchRoomTicket(async () => make())).toEqual({ kind: 'failed' })
  })

  test('a network error never throws', async () => {
    expect(
      await fetchRoomTicket(async () => {
        throw new TypeError('Failed to fetch')
      }),
    ).toEqual({ kind: 'failed' })
  })

  test('a hung account service is given up on after the timeout', async () => {
    const hung = (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    expect(await fetchRoomTicket(hung, 20)).toEqual({ kind: 'failed' })
  })
})

describe('createRoomRequest and the Friendly Bet proposal', () => {
  const config = { maxPlayers: 2, languages: ['vi'] }
  const bodyOf = async (request: Parameters<typeof createRoomRequest>[0]) => {
    let body: unknown = null
    await createRoomRequest(request, async (_input, init) => {
      body = JSON.parse(String(init?.body))
      return json({ code: 'K7QM' })
    })
    return body as Record<string, unknown>
  }

  test('plain Friendly sends no challenge at all (nothing extra on the default path)', async () => {
    expect(await bodyOf({ venue: 'beer-house', config })).not.toHaveProperty('challenge')
    expect(await bodyOf({ venue: 'beer-house', config, challenge: { mode: 'friendly' } })).not.toHaveProperty('challenge')
  })

  test('a Friendly Bet sends the mode and the description', async () => {
    const body = await bodyOf({ venue: 'beer-house', config, challenge: { mode: 'friendly-bet', description: 'một ly bia' } })
    expect(body.challenge).toEqual({ mode: 'friendly-bet', description: 'một ly bia' })
  })
})

describe('affirmAgeOnProfile', () => {
  test('puts ageAffirmed: true on the profile, same origin with the cookie', async () => {
    let seen: { input: string; init?: RequestInit } | null = null
    const ok = await affirmAgeOnProfile(async (input, init) => {
      seen = { input, init }
      return json({})
    })
    expect(ok).toBe(true)
    expect(seen).toMatchObject({ input: '/api/account/profile', init: { method: 'PUT', credentials: 'same-origin' } })
    expect(JSON.parse(String((seen as { init?: RequestInit } | null)?.init?.body))).toEqual({ ageAffirmed: true })
  })

  test('a guest (401) or a network error is silent', async () => {
    expect(await affirmAgeOnProfile(async () => json({}, 401))).toBe(false)
    expect(
      await affirmAgeOnProfile(async () => {
        throw new TypeError('Failed to fetch')
      }),
    ).toBe(false)
  })
})
