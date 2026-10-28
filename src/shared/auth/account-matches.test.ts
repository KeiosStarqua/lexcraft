import { describe, expect, test } from 'bun:test'
import type { MatchHistoryEntry, MatchHistoryPage } from '@/core'
import { fetchMatches, isMatchHistoryPage, type FetchLike } from './account-api'

const entry: MatchHistoryEntry = {
  id: 'room-1',
  venue: 'beer-house',
  table: null,
  finishedAt: 5,
  reason: 'completed',
  rewardMode: 'friendly-bet',
  rewardText: 'Một ly trà',
  players: [
    { nickname: 'Minh', result: 'win', score: 3, me: true },
    { nickname: 'Lan', result: 'loss', score: 1, me: false },
  ],
}
const page: MatchHistoryPage = { matches: [entry], nextBefore: 5 }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const respond = (response: Response): FetchLike => async () => response

describe('fetchMatches', () => {
  test('asks for the own history with before and a limit capped at 50', async () => {
    const urls: string[] = []
    const spy: FetchLike = async (url) => {
      urls.push(url)
      return json(page)
    }
    expect(await fetchMatches({}, spy)).toEqual({ kind: 'ok', page })
    await fetchMatches({ before: 99, limit: 500 }, spy)
    expect(urls).toEqual(['/api/account/matches?limit=50', '/api/account/matches?before=99&limit=50'])
  })
  test('401 is signed out', async () => {
    expect(await fetchMatches({}, respond(json({ error: { code: 'unauthorized', message: 'x' } }, 401)))).toEqual({ kind: 'signed-out' })
  })
  test('network failure, 5xx, an app-shell answer and a malformed page are errors', async () => {
    const failing: FetchLike = async () => {
      throw new TypeError('network')
    }
    expect(await fetchMatches({}, failing)).toEqual({ kind: 'error' })
    expect(await fetchMatches({}, respond(new Response('bad', { status: 502 })))).toEqual({ kind: 'error' })
    const shell = new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })
    expect(await fetchMatches({}, respond(shell))).toEqual({ kind: 'error' })
    expect(await fetchMatches({}, respond(json({ matches: [{ id: 1 }], nextBefore: null })))).toEqual({ kind: 'error' })
  })
  test('page shape check', () => {
    expect(isMatchHistoryPage({ matches: [], nextBefore: null })).toBe(true)
    expect(isMatchHistoryPage(page)).toBe(true)
    expect(isMatchHistoryPage({ matches: [{ ...entry, reason: 'weird' }], nextBefore: null })).toBe(false)
    expect(isMatchHistoryPage({ matches: [], nextBefore: 'x' })).toBe(false)
    expect(isMatchHistoryPage(null)).toBe(false)
  })
})
