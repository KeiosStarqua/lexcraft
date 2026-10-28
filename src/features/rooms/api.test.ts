import { describe, expect, test } from 'bun:test'
import { fetchRoomTicket } from './api'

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
