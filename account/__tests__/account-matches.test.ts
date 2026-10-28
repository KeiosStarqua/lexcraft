import { afterEach, describe, expect, test } from 'bun:test'
import {
  parseMatchRecordInput,
  type MatchHistoryPage,
  type MatchPlayerInput,
  type MatchRecordInput,
} from '@/core'
import { DELETED_NICKNAME } from '../matches'
import { INTERNAL_TOKEN, ORIGIN, boot, call, captureLogs, cleanup, mintSession } from './helpers'

/**
 * Match records (plan F2), account side: the idempotent internal upsert, the
 * bearer gate, the user's own paged history, and anonymising on deletion.
 */

afterEach(cleanup)

const T0 = 1_800_000_000_000
const auth = { authorization: `Bearer ${INTERNAL_TOKEN}` }

function player(seat: number, nickname: string, userId: string | null, score: number, result: MatchPlayerInput['result']): MatchPlayerInput {
  return { seat, nickname, userId, score, result }
}

function record(roomKey: string, players: readonly MatchPlayerInput[], overrides: Partial<MatchRecordInput> = {}): MatchRecordInput {
  const input: MatchRecordInput = {
    roomKey,
    venue: 'beer-house',
    table: 'T07',
    packId: 'lexcraft',
    rewardMode: 'friendly-bet',
    rewardText: 'Người thua mời nước',
    agreedAt: T0 + 1000,
    reason: 'completed',
    startedAt: T0 + 2000,
    finishedAt: T0 + 60_000,
    players,
    ...overrides,
  }
  const checked = parseMatchRecordInput(input)
  if (!checked.ok) throw new Error(`test record is invalid: ${checked.error}`)
  return input
}

const post = (server: Awaited<ReturnType<typeof boot>>, body: unknown, headers: Record<string, string> = auth) =>
  call(server, '/api/account/internal/matches', { method: 'POST', headers, body })

const history = async (server: Awaited<ReturnType<typeof boot>>, cookie: string, query = ''): Promise<MatchHistoryPage> => {
  const res = await call(server, `/api/account/matches${query}`, { cookie })
  expect(res.status).toBe(200)
  return (await res.json()) as MatchHistoryPage
}

const rows = (server: Awaited<ReturnType<typeof boot>>, table: string): number =>
  (server.db.query(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

describe('POST /api/account/internal/matches', () => {
  test('stores a record once: the same room key twice is one record', async () => {
    const server = await boot()
    const { userId } = await mintSession(server)
    const body = record('room-aaaaaaaa-1', [player(0, 'Mai', userId, 12, 'win'), player(1, 'Khách', null, 7, 'loss')])
    const first = await post(server, body)
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ status: 'created' })
    const again = await post(server, body)
    expect(await again.json()).toEqual({ status: 'duplicate' })
    // A retry that differs in content still changes nothing: the first write wins.
    const changed = record('room-aaaaaaaa-1', [player(0, 'Mai', userId, 99, 'win'), player(1, 'Khách', null, 7, 'loss')])
    expect(await (await post(server, changed)).json()).toEqual({ status: 'duplicate' })
    expect(rows(server, 'match_record')).toBe(1)
    expect(rows(server, 'match_player')).toBe(2)
    expect((server.db.query('SELECT score FROM match_player WHERE seat = 0').get() as { score: number }).score).toBe(12)
  })

  test('a wrong, missing or session credential is 401 and stores nothing', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    const body = record('room-bbbbbbbb-1', [player(0, 'An', null, 3, 'win'), player(1, 'Bình', null, 1, 'loss')])
    expect((await post(server, body, {})).status).toBe(401)
    expect((await post(server, body, { authorization: 'Bearer wrong-token' })).status).toBe(401)
    expect((await call(server, '/api/account/internal/matches', { method: 'POST', cookie, body })).status).toBe(401)
    expect(rows(server, 'match_record')).toBe(0)
  })

  test('an invalid record is 400 and stores nothing', async () => {
    const server = await boot()
    const good = record('room-cccccccc-1', [player(0, 'An', null, 3, 'win'), player(1, 'Bình', null, 1, 'loss')])
    for (const bad of [
      { ...good, extra: true },
      { ...good, roomKey: 'x' },
      { ...good, players: [good.players[0]] },
      { ...good, rewardMode: 'friendly' },
      'not an object',
    ]) {
      expect((await post(server, bad)).status).toBe(400)
    }
    expect((await call(server, '/api/account/internal/matches', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' } })).status).toBe(400)
    expect(rows(server, 'match_record')).toBe(0)
  })

  test('a user id that has no account (deleted before a late retry) is stored as an anonymised guest', async () => {
    const server = await boot()
    const body = record('room-dddddddd-1', [player(0, 'Ghost', 'gone_user', 5, 'win'), player(1, 'Bình', null, 1, 'loss')])
    expect(await (await post(server, body)).json()).toEqual({ status: 'created' })
    const seat = server.db.query('SELECT nickname, user_id FROM match_player WHERE seat = 0').get()
    expect(seat).toEqual({ nickname: DELETED_NICKNAME, user_id: null })
  })

  test('a plain friendly game and an ended or expired one with no winner are stored', async () => {
    const server = await boot()
    const { userId, cookie } = await mintSession(server)
    const friendly = record('room-eeeeeeee-1', [player(0, 'Mai', userId, 4, 'tie'), player(1, 'Bình', null, 4, 'tie')], {
      rewardMode: 'friendly',
      rewardText: null,
      agreedAt: null,
    })
    const ended = record('room-eeeeeeee-2', [player(0, 'Mai', userId, 2, 'none'), player(1, 'Bình', null, 9, 'none')], {
      reason: 'ended',
      rewardMode: 'friendly',
      rewardText: null,
      agreedAt: null,
      finishedAt: T0 + 90_000,
    })
    await post(server, friendly)
    await post(server, ended)
    const page = await history(server, cookie)
    expect(page.matches.map((m) => [m.reason, m.rewardMode, m.rewardText])).toEqual([
      ['ended', 'friendly', null],
      ['completed', 'friendly', null],
    ])
  })

  test('logs record a status, never nicknames, user ids or the token', async () => {
    const logs = captureLogs()
    const server = await boot({}, { logger: logs.logger })
    const { userId } = await mintSession(server)
    await post(server, record('room-ffffffff-1', [player(0, 'Tên Riêng Tư', userId, 5, 'win'), player(1, 'Bình', null, 1, 'loss')]))
    await post(server, { nope: true })
    const all = logs.lines.join('\n')
    expect(all).toContain('account.match.recorded')
    for (const secret of ['Tên Riêng Tư', userId, INTERNAL_TOKEN, 'room-ffffffff-1', 'Người thua mời nước']) {
      expect(all).not.toContain(secret)
    }
  })
})

describe('GET /api/account/matches', () => {
  test('needs a session', async () => {
    const server = await boot()
    expect((await call(server, '/api/account/matches')).status).toBe(401)
    expect((await call(server, '/api/account/matches', { headers: auth })).status).toBe(401)
  })

  test('shows the opponent, the result and the agreement text of my own matches only', async () => {
    const server = await boot()
    const me = await mintSession(server)
    const other = await mintSession(server)
    await post(server, record('room-gggggggg-1', [player(0, 'Mai', me.userId, 12, 'win'), player(1, 'Khách Lạ', null, 7, 'loss')]))
    await post(server, record('room-gggggggg-2', [player(0, 'Xa', other.userId, 3, 'loss'), player(1, 'Lạ', null, 8, 'win')]))
    const page = await history(server, me.cookie)
    expect(page.nextBefore).toBeNull()
    expect(page.matches).toEqual([
      {
        id: 'room-gggggggg-1',
        venue: 'beer-house',
        table: 'T07',
        finishedAt: T0 + 60_000,
        reason: 'completed',
        rewardMode: 'friendly-bet',
        rewardText: 'Người thua mời nước',
        players: [
          { nickname: 'Mai', result: 'win', score: 12, me: true },
          { nickname: 'Khách Lạ', result: 'loss', score: 7, me: false },
        ],
      },
    ])
    expect(JSON.stringify(page)).not.toContain(me.userId)
    expect(await history(server, other.cookie)).toMatchObject({ matches: [{ id: 'room-gggggggg-2' }] })
  })

  test('the guest row exists with a null user id and is not shown to anyone', async () => {
    const server = await boot()
    const me = await mintSession(server)
    await post(server, record('room-hhhhhhhh-1', [player(0, 'Mai', me.userId, 12, 'win'), player(1, 'Khách Lạ', null, 7, 'loss')]))
    const guest = server.db.query('SELECT nickname, user_id FROM match_player WHERE seat = 1').get()
    expect(guest).toEqual({ nickname: 'Khách Lạ', user_id: null })
  })

  test('pages newest first with before and limit', async () => {
    const server = await boot()
    const me = await mintSession(server)
    for (let i = 1; i <= 5; i++) {
      await post(
        server,
        record(`room-iiiiiiii-${i}`, [player(0, 'Mai', me.userId, i, 'win'), player(1, 'Bình', null, 0, 'loss')], {
          finishedAt: T0 + 60_000 + i * 1000,
        }),
      )
    }
    const first = await history(server, me.cookie, '?limit=2')
    expect(first.matches.map((m) => m.id)).toEqual(['room-iiiiiiii-5', 'room-iiiiiiii-4'])
    expect(first.nextBefore).toBe(T0 + 60_000 + 4000)
    const second = await history(server, me.cookie, `?limit=2&before=${first.nextBefore}`)
    expect(second.matches.map((m) => m.id)).toEqual(['room-iiiiiiii-3', 'room-iiiiiiii-2'])
    const last = await history(server, me.cookie, `?limit=2&before=${second.nextBefore}`)
    expect(last.matches.map((m) => m.id)).toEqual(['room-iiiiiiii-1'])
    expect(last.nextBefore).toBeNull()
    expect((await history(server, me.cookie)).matches).toHaveLength(5)
  })

  test.each(['?limit=0', '?limit=51', '?limit=abc', '?before=-1', '?before=x', '?before=0'])('%s is 400', async (query) => {
    const server = await boot()
    const me = await mintSession(server)
    expect((await call(server, `/api/account/matches${query}`, { cookie: me.cookie })).status).toBe(400)
  })

  test('an empty history is an empty page', async () => {
    const server = await boot()
    const me = await mintSession(server)
    expect(await history(server, me.cookie)).toEqual({ matches: [], nextBefore: null })
  })
})

describe('account deletion', () => {
  test('anonymises the deleted user seats and keeps the record for the opponent', async () => {
    const server = await boot()
    const mai = await mintSession(server)
    const binh = await mintSession(server)
    await post(server, record('room-jjjjjjjj-1', [player(0, 'Mai', mai.userId, 12, 'win'), player(1, 'Bình', binh.userId, 7, 'loss')]))
    expect((await call(server, '/api/account/me', { method: 'DELETE', cookie: mai.cookie, origin: ORIGIN })).status).toBe(200)

    const page = await history(server, binh.cookie)
    expect(page.matches).toHaveLength(1)
    expect(page.matches[0]?.players).toEqual([
      { nickname: DELETED_NICKNAME, result: 'win', score: 12, me: false },
      { nickname: 'Bình', result: 'loss', score: 7, me: true },
    ])
    expect(rows(server, 'match_record')).toBe(1)
    expect(server.db.query('SELECT user_id FROM match_player WHERE seat = 0').get()).toEqual({ user_id: null })
    expect(JSON.stringify(server.db.query('SELECT * FROM match_player').all())).not.toContain(mai.userId)
  })

  test('a record that arrives after the deletion is stored anonymised too', async () => {
    const server = await boot()
    const mai = await mintSession(server)
    await call(server, '/api/account/me', { method: 'DELETE', cookie: mai.cookie, origin: ORIGIN })
    await post(server, record('room-kkkkkkkk-1', [player(0, 'Mai', mai.userId, 12, 'win'), player(1, 'Bình', null, 7, 'loss')]))
    expect(server.db.query('SELECT nickname, user_id FROM match_player WHERE seat = 0').get()).toEqual({
      nickname: DELETED_NICKNAME,
      user_id: null,
    })
  })
})
