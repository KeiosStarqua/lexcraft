import { describe, expect, test } from 'bun:test'
import {
  parseMatchRecordInput,
  serializeMatchRecordInput,
  type AccountRoute,
  type MatchRecordInput,
} from '@/core'
import { INTERNAL_ROUTES } from '@/core'

const T0 = 1_700_000_000_000

const bet: MatchRecordInput = {
  roomKey: '3f2b8c1e-5d4a-4e9b-8a77-0c1d2e3f4a5b',
  venue: 'beer-house',
  table: 'T07',
  packId: 'lexcraft',
  rewardMode: 'friendly-bet',
  rewardText: 'Người thua mời người thắng một ly trà',
  agreedAt: T0 + 5_000,
  reason: 'completed',
  startedAt: T0 + 10_000,
  finishedAt: T0 + 1_810_000,
  players: [
    { seat: 0, nickname: 'An', userId: 'usr_Abc123', score: 41, result: 'win' },
    { seat: 1, nickname: 'Bình', userId: null, score: 33, result: 'loss' },
  ],
}

/** Frozen wire body: the rooms server posts exactly this shape. */
const GOLDEN_JSON =
  '{"roomKey":"3f2b8c1e-5d4a-4e9b-8a77-0c1d2e3f4a5b","venue":"beer-house","table":"T07","packId":"lexcraft","rewardMode":"friendly-bet","rewardText":"Người thua mời người thắng một ly trà","agreedAt":1700000005000,"reason":"completed","startedAt":1700000010000,"finishedAt":1700001810000,"players":[{"seat":0,"nickname":"An","userId":"usr_Abc123","score":41,"result":"win"},{"seat":1,"nickname":"Bình","userId":null,"score":33,"result":"loss"}]}'

const ok = (input: unknown) => {
  const r = parseMatchRecordInput(input)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const bad = (input: unknown) => parseMatchRecordInput(input).ok

describe('MatchRecordInput golden', () => {
  test('serialises to the pinned JSON and parses back to the same record', () => {
    expect(serializeMatchRecordInput(bet)).toBe(GOLDEN_JSON)
    expect(ok(JSON.parse(GOLDEN_JSON))).toEqual(bet)
    expect(serializeMatchRecordInput(ok(JSON.parse(GOLDEN_JSON)))).toBe(GOLDEN_JSON)
  })

  test('canonicalises key order', () => {
    const shuffled = JSON.parse(GOLDEN_JSON) as Record<string, unknown>
    const reversed = Object.fromEntries(Object.entries(shuffled).reverse())
    expect(serializeMatchRecordInput(ok(reversed))).toBe(GOLDEN_JSON)
  })
})

describe('MatchRecordInput validator', () => {
  test('plain friendly games, ended and expired rooms, ties and bigger rooms', () => {
    const friendly = { ...bet, rewardMode: 'friendly', rewardText: null, agreedAt: null }
    expect(bad(friendly)).toBe(true)
    const ended = { ...friendly, reason: 'ended', players: bet.players.map((p) => ({ ...p, result: 'none' })) }
    expect(bad(ended)).toBe(true)
    expect(bad({ ...ended, reason: 'expired' })).toBe(true)
    const tie = { ...friendly, players: bet.players.map((p) => ({ ...p, score: 37, result: 'tie' })) }
    expect(bad(tie)).toBe(true)
    const four = {
      ...friendly,
      players: [
        { seat: 0, nickname: 'A', userId: null, score: 9, result: 'tie' },
        { seat: 1, nickname: 'B', userId: null, score: 9, result: 'tie' },
        { seat: 2, nickname: 'C', userId: 'u3', score: 4, result: 'loss' },
      ],
    }
    expect(bad(four)).toBe(true)
  })

  test('rejects missing, extra and badly typed top-level fields', () => {
    for (const input of [null, 'x', [], {}]) expect(bad(input)).toBe(false)
    for (const key of Object.keys(bet)) {
      const { [key]: _drop, ...rest } = bet as unknown as Record<string, unknown>
      expect(bad(rest)).toBe(false)
    }
    expect(bad({ ...bet, extra: 1 })).toBe(false)
    expect(bad({ ...bet, roomKey: 'short' })).toBe(false)
    expect(bad({ ...bet, venue: 'Beer House' })).toBe(false)
    expect(bad({ ...bet, table: 'way-too-long-table' })).toBe(false)
    expect(bad({ ...bet, packId: 'chess' })).toBe(false)
    expect(bad({ ...bet, reason: 'quit' })).toBe(false)
    expect(bad({ ...bet, startedAt: bet.finishedAt + 1 })).toBe(false)
    expect(bad({ ...bet, startedAt: 1.5 })).toBe(false)
  })

  test('agreement consistency', () => {
    expect(bad({ ...bet, rewardText: null })).toBe(false)
    expect(bad({ ...bet, rewardText: '  untidy ' })).toBe(false)
    expect(bad({ ...bet, rewardText: 'a'.repeat(81) })).toBe(false)
    expect(bad({ ...bet, rewardText: 'bad\u0000text' })).toBe(false)
    expect(bad({ ...bet, agreedAt: null })).toBe(false)
    expect(bad({ ...bet, agreedAt: bet.finishedAt + 1 })).toBe(false)
    expect(bad({ ...bet, rewardMode: 'friendly' })).toBe(false)
    const three = [...bet.players, { seat: 2, nickname: 'Chi', userId: null, score: 1, result: 'loss' }]
    expect(bad({ ...bet, players: three })).toBe(false)
  })

  test('player rules', () => {
    const [a, b] = bet.players as [MatchRecordInput['players'][number], MatchRecordInput['players'][number]]
    expect(bad({ ...bet, players: [a] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, seat: 2 }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, nickname: ' Bình' }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, userId: 'a b' }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, score: -1 }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, score: 2.5 }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, userId: a.userId }] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, extra: 1 }] })).toBe(false)
  })

  test('outcome must match the reason and the scores', () => {
    const [a, b] = bet.players as [MatchRecordInput['players'][number], MatchRecordInput['players'][number]]
    expect(bad({ ...bet, players: [a, { ...b, result: 'none' }] })).toBe(false)
    expect(bad({ ...bet, players: [{ ...a, result: 'loss' }, b] })).toBe(false)
    expect(bad({ ...bet, players: [{ ...a, result: 'tie' }, b] })).toBe(false)
    expect(bad({ ...bet, players: [{ ...a, score: 10 }, b] })).toBe(false)
    expect(bad({ ...bet, players: [a, { ...b, score: 41 }] })).toBe(false)
    expect(bad({ ...bet, reason: 'ended' })).toBe(false)
    expect(bad({ ...bet, reason: 'expired' })).toBe(false)
  })

  test('the internal route table lists only real routes', () => {
    const routes: readonly AccountRoute[] = INTERNAL_ROUTES
    expect(routes).toEqual(['POST /api/account/internal/matches'])
  })
})
