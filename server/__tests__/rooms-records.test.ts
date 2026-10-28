import { afterEach, describe, expect, test } from 'bun:test'
import {
  createAvatarId,
  createSeededRandom,
  parseMatchRecordInput,
  type ClientMessage,
  type MatchHistoryPage,
  type MatchRecordInput,
  type RoomView,
  type ServerMessage,
} from '@/core'
import { boot as bootAccount, call as callAccount, cleanup as cleanupAccount, mintSession, INTERNAL_TOKEN, TICKET_SECRET } from '../../account/__tests__/helpers'
import { createAccountClient, RETRY_DELAYS_MS, type MatchRecorder } from '../account-client'
import { DEFAULT_DICTIONARY_DIR, type ServerConfig } from '../config'
import { createDictionaryStore } from '../dictionaries'
import { startRoomsServer, type RunningServer, type ServerDeps } from '../server'

/**
 * Challenge / agree handlers and match records (plan unit F2): the rooms
 * server with a fake recorder, the poster against a fake fetch, and one test
 * that runs a real account service beside a real rooms server.
 */

const ORIGIN = 'https://lexcraft.test'
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const PAIRS = [...LETTERS].flatMap((a) => [...LETTERS].map((b) => `${a}${b}`)).join('\n')
const BET = { mode: 'friendly-bet', description: 'Người thua mời nước' } as const

const config = (overrides: Partial<ServerConfig> = {}): ServerConfig => ({
  port: 0,
  hostname: '127.0.0.1',
  dev: false,
  allowedOrigins: [ORIGIN],
  dictionaryDir: DEFAULT_DICTIONARY_DIR,
  ...overrides,
})

const running: RunningServer[] = []
const sockets: Client[] = []

function boot(deps: ServerDeps = {}, cfg: Partial<ServerConfig> = {}): RunningServer {
  const server = startRoomsServer(config(cfg), {
    dictionaries: createDictionaryStore(async () => PAIRS),
    tokenRandom: createSeededRandom(11),
    gameRandom: createSeededRandom(7),
    logger: () => {},
    ...deps,
  })
  running.push(server)
  return server
}

afterEach(async () => {
  for (const client of sockets.splice(0)) client.ws.close()
  for (const server of running.splice(0)) await server.stop()
  await cleanupAccount()
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until<T>(read: () => T | Promise<T>, ok: (value: T) => boolean, timeoutMs = 3000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  while (true) {
    const value = await read()
    if (ok(value) || Date.now() > deadline) return value
    await sleep(20)
  }
}

class Client {
  readonly ws: WebSocket
  readonly inbox: ServerMessage[] = []
  private waiter: (() => void) | null = null

  constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener('message', (event) => {
      this.inbox.push(JSON.parse(String(event.data)) as ServerMessage)
      this.waiter?.()
    })
  }

  send(message: ClientMessage | { type: string; [key: string]: unknown }): void {
    this.ws.send(JSON.stringify(message))
  }

  async next<T extends ServerMessage['type']>(type: T, timeoutMs = 2000): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + timeoutMs
    while (this.inbox.length === 0) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for "${type}"`)
      await new Promise<void>((resolve) => {
        this.waiter = resolve
        setTimeout(resolve, 25)
      })
    }
    const message = this.inbox.shift() as ServerMessage
    if (message.type !== type) throw new Error(`expected "${type}", got ${JSON.stringify(message)}`)
    return message as Extract<ServerMessage, { type: T }>
  }

  async view(): Promise<RoomView> {
    return (await this.next('view')).view
  }
}

const BunWebSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket

async function connect(server: RunningServer, code: string): Promise<Client> {
  const ws = new BunWebSocket(`ws://127.0.0.1:${server.port}/api/rooms/${code}/ws`, { headers: { Origin: ORIGIN } })
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve())
    ws.addEventListener('error', () => reject(new Error('socket failed to open')))
  })
  const client = new Client(ws)
  sockets.push(client)
  return client
}

async function createRoom(server: RunningServer, body: unknown): Promise<Response> {
  return fetch(`${server.url}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

const roomBody = (challenge?: unknown, maxPlayers = 2) => ({
  venue: 'beer-house',
  table: 'T07',
  config: { languages: ['en'], maxPlayers },
  ...(challenge === undefined ? {} : { challenge }),
})

async function newRoom(server: RunningServer, challenge?: unknown, maxPlayers = 2): Promise<string> {
  const response = await createRoom(server, roomBody(challenge, maxPlayers))
  expect(response.status).toBe(200)
  return ((await response.json()) as { code: string }).code
}

async function seat(client: Client, nickname: string, extra: Record<string, unknown> = {}): Promise<RoomView> {
  client.send({ type: 'join', nickname, ...extra })
  return (await client.next('joined')).view
}

/** Two seats, an optional proposal, both agreed when it is a bet, and the game started. */
async function startedRoom(server: RunningServer, challenge?: unknown, hostExtra: Record<string, unknown> = {}) {
  const code = await newRoom(server, challenge)
  const a = await connect(server, code)
  const b = await connect(server, code)
  await seat(a, 'An', hostExtra)
  await seat(b, 'Binh')
  await a.view()
  if (challenge !== undefined) {
    b.send({ type: 'agree', ageAffirmed: true })
    await a.view()
    await b.view()
  }
  a.send({ type: 'start' })
  const viewA = await a.view()
  const viewB = await b.view()
  return { code, a, b, viewA, viewB }
}

/** A places two tiles, then both pass: the game ends and A wins. */
async function playToTheEnd(a: Client, b: Client, viewA: RoomView, viewB: RoomView): Promise<{ a: RoomView; b: RoomView }> {
  const rack = viewA.myRack
  a.send({
    type: 'place',
    base: viewA.version,
    placements: [
      { x: 7, y: 7, letter: rack[0] as string },
      { x: 8, y: 7, letter: rack[1] as string },
    ],
  })
  const afterA = await a.view()
  const afterB = await b.view()
  b.send({ type: 'pass', base: afterB.version })
  await b.view()
  const beforeLast = await a.view()
  a.send({ type: 'pass', base: beforeLast.version })
  const finalA = await a.view()
  const finalB = await b.view()
  expect(afterA.version).toBeLessThan(finalA.version)
  void viewB
  return { a: finalA, b: finalB }
}

class FakeRecorder implements MatchRecorder {
  readonly records: { record: MatchRecordInput; label: string }[] = []
  record(record: MatchRecordInput, label: string): void {
    this.records.push({ record, label })
  }
  pending = () => 0
  stop = () => {}
}

// ---------------------------------------------------------------- challenge / agree

describe('create with a challenge', () => {
  test('a plain room is Friendly; a bet needs two seats and a clean description', async () => {
    const server = boot()
    expect((await createRoom(server, roomBody())).status).toBe(200)
    expect((await createRoom(server, roomBody({ mode: 'friendly' }))).status).toBe(200)
    expect((await createRoom(server, roomBody(BET))).status).toBe(200)

    for (const [bad, seats] of [
      [BET, 3],
      [{ mode: 'friendly-bet' }, 2],
      [{ mode: 'friendly-bet', description: '   ' }, 2],
      [{ mode: 'friendly', description: 'free drinks' }, 2],
      [{ mode: 'bribe' }, 2],
      ['friendly-bet', 2],
      [[BET], 2],
      [null, 2],
    ] as const) {
      const response = await createRoom(server, roomBody(bad, seats))
      expect([bad, seats, response.status]).toEqual([bad, seats, 400])
      expect(((await response.json()) as { error: { code: string } }).error.code).toMatch(/^(challenge-invalid|invalid-message)$/)
    }
  })

  test('a long description is cut to 80 characters, not refused', async () => {
    const server = boot()
    const code = await newRoom(server, { mode: 'friendly-bet', description: 'x'.repeat(200) })
    const a = await connect(server, code)
    expect((await seat(a, 'An')).challenge?.description).toBe('x'.repeat(80))
  })

  test('the stored proposal reaches the lobby view with the host already agreed', async () => {
    const server = boot()
    const code = await newRoom(server, { mode: 'friendly-bet', description: '  Người thua   mời nước ' })
    const a = await connect(server, code)
    const view = await seat(a, 'An')
    expect(view.challenge).toMatchObject({ mode: 'friendly-bet', description: 'Người thua mời nước', agreed: [true], allAgreed: true })
    const b = await connect(server, code)
    const joined = await seat(b, 'Binh')
    expect(joined.challenge).toMatchObject({ agreed: [true, false], allAgreed: false })
  })
})

describe('challenge and agree messages', () => {
  test('Start waits for the other seat; agree needs the age affirmation; the host proposal resets agreements', async () => {
    const server = boot()
    const code = await newRoom(server, BET)
    const a = await connect(server, code)
    const b = await connect(server, code)
    await seat(a, 'An')
    await seat(b, 'Binh')
    await a.view()

    a.send({ type: 'start' })
    expect((await a.next('error')).code).toBe('challenge-not-agreed')

    b.send({ type: 'agree', ageAffirmed: false })
    expect((await b.next('error')).code).toBe('challenge-invalid')

    b.send({ type: 'agree', ageAffirmed: true })
    expect((await a.view()).challenge?.allAgreed).toBe(true)
    expect((await b.view()).challenge?.agreed).toEqual([true, true])

    // A different proposal clears Binh's agreement for everyone.
    a.send({ type: 'challenge', challenge: { mode: 'friendly-bet', description: 'Cà phê' } })
    const changed = await a.view()
    expect(changed.challenge).toMatchObject({ description: 'Cà phê', agreed: [true, false], allAgreed: false })
    await b.view()
    a.send({ type: 'start' })
    expect((await a.next('error')).code).toBe('challenge-not-agreed')
  })

  test('only the host proposes, a bad proposal is challenge-invalid, and nothing changes after Start', async () => {
    const server = boot()
    const { a, b, viewA } = await startedRoom(server, BET)
    expect(viewA.status).toBe('playing')
    a.send({ type: 'challenge', challenge: { mode: 'friendly' } })
    expect((await a.next('error')).code).toBe('bad-state')
    b.send({ type: 'agree', ageAffirmed: true })
    expect((await b.next('error')).code).toBe('bad-state')
    b.send({ type: 'challenge', challenge: { mode: 'friendly' } })
    expect((await b.next('error')).code).toBe('not-host')

    const code = await newRoom(server)
    const host = await connect(server, code)
    await seat(host, 'Host')
    host.send({ type: 'challenge', challenge: { mode: 'friendly-bet', description: '' } })
    expect((await host.next('error')).code).toBe('challenge-invalid')
    host.send({ type: 'challenge', challenge: { mode: 'friendly-bet', description: 'Bia' } })
    expect((await host.view()).challenge?.mode).toBe('friendly-bet')
    host.send({ type: 'challenge', challenge: { mode: 'friendly' } })
    expect((await host.view()).challenge?.mode).toBe('friendly')
  })

  test('plain Friendly needs no agreement: Start works at once', async () => {
    const server = boot()
    const { viewA } = await startedRoom(server)
    expect(viewA.status).toBe('playing')
    expect(viewA.challenge?.mode).toBe('friendly')
  })
})

// ---------------------------------------------------------------- records handed to the poster

describe('records on finish, End game and expiry', () => {
  test('a finished Friendly Bet is recorded once, valid, with the winner and the agreement', async () => {
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder })
    const { code, a, b, viewA, viewB } = await startedRoom(server, BET)
    expect(recorder.records).toEqual([])
    const final = await playToTheEnd(a, b, viewA, viewB)
    expect(final.a.status).toBe('finished')

    expect(recorder.records).toHaveLength(1)
    const { record, label } = recorder.records[0] as { record: MatchRecordInput; label: string }
    expect(label).toBe(code)
    expect(parseMatchRecordInput(record).ok).toBe(true)
    expect(record).toMatchObject({
      venue: 'beer-house',
      table: 'T07',
      packId: 'lexcraft',
      rewardMode: 'friendly-bet',
      rewardText: 'Người thua mời nước',
      reason: 'completed',
    })
    expect(record.players.map((p) => [p.seat, p.nickname, p.userId, p.result])).toEqual([
      [0, 'An', null, 'win'],
      [1, 'Binh', null, 'loss'],
    ])
    expect(record.players[0]?.score).toBeGreaterThan(record.players[1]?.score ?? 0)

    // Later activity on the finished room does not post it again.
    server.service.sweep()
    b.ws.close()
    await sleep(50)
    server.service.sweep()
    expect(recorder.records).toHaveLength(1)
  })

  test('a plain Friendly game is recorded too, with no agreement text', async () => {
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder })
    const { a, b, viewA, viewB } = await startedRoom(server)
    await playToTheEnd(a, b, viewA, viewB)
    expect(recorder.records[0]?.record).toMatchObject({ rewardMode: 'friendly', rewardText: null, agreedAt: null, reason: 'completed' })
  })

  test('End game after 5 minutes away records "ended" with no winner', async () => {
    let clock = 1_700_000_000_000
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder, now: () => clock })
    const { a, b } = await startedRoom(server, BET)
    b.ws.close()
    await a.view()
    clock += 5 * 60_000
    a.send({ type: 'end' })
    expect((await a.view()).status).toBe('closed')
    expect(recorder.records).toHaveLength(1)
    const record = recorder.records[0]?.record as MatchRecordInput
    expect(record.reason).toBe('ended')
    expect(record.players.map((p) => p.result)).toEqual(['none', 'none'])
    expect(record.rewardText).toBe('Người thua mời nước')
  })

  test('a started game nobody returns to is recorded "expired" by the sweep, once', async () => {
    let clock = 1_700_000_000_000
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder, now: () => clock })
    const { a, b } = await startedRoom(server)
    a.ws.close()
    b.ws.close()
    await sleep(50)
    clock += 2 * 3_600_000 + 1000
    server.service.sweep()
    server.service.sweep()
    expect(recorder.records).toHaveLength(1)
    expect(recorder.records[0]?.record.reason).toBe('expired')
  })

  test('a lobby that never started and a host who leaves record nothing', async () => {
    let clock = 1_700_000_000_000
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder, now: () => clock })
    const idle = await connect(server, await newRoom(server, BET))
    await seat(idle, 'An')
    const leaving = await connect(server, await newRoom(server))
    await seat(leaving, 'Binh')
    leaving.send({ type: 'leave' })
    await sleep(50)
    clock += 31 * 60_000
    server.service.sweep()
    expect(recorder.records).toEqual([])
  })

  test('a ticketed seat carries its user id into the record, a guest carries null', async () => {
    const recorder = new FakeRecorder()
    const verifier = { verify: async () => ({ ok: true as const, userId: 'user_abc', avatar: createAvatarId(new Uint8Array(16).fill(3)) }) }
    const server = boot({ records: recorder, tickets: verifier })
    const { a, b, viewA, viewB } = await startedRoom(server, undefined, { ticket: 'any' })
    await playToTheEnd(a, b, viewA, viewB)
    expect(recorder.records[0]?.record.players.map((p) => p.userId)).toEqual(['user_abc', null])
  })

  test('a recorder that throws never disturbs the game', async () => {
    const throwing: MatchRecorder = {
      record: () => {
        throw new Error('boom')
      },
      pending: () => 0,
      stop: () => {},
    }
    const server = boot({ records: throwing })
    const { a, b, viewA, viewB } = await startedRoom(server)
    const final = await playToTheEnd(a, b, viewA, viewB)
    expect(final.a.status).toBe('finished')
  })

  test('with no account configured the rooms server starts and plays (nothing is posted)', async () => {
    const server = boot()
    const { a, b, viewA, viewB } = await startedRoom(server, BET)
    const final = await playToTheEnd(a, b, viewA, viewB)
    expect(final.b.status).toBe('finished')
  })
})

// ---------------------------------------------------------------- the poster

describe('account-client', () => {
  const record = (): MatchRecordInput => ({
    roomKey: 'room-key-0001',
    venue: 'beer-house',
    table: null,
    packId: 'lexcraft',
    rewardMode: 'friendly',
    rewardText: null,
    agreedAt: null,
    reason: 'completed',
    startedAt: 1_700_000_000_000,
    finishedAt: 1_700_000_060_000,
    players: [
      { seat: 0, nickname: 'Riêng Tư', userId: 'user_secret', score: 5, result: 'win' },
      { seat: 1, nickname: 'Bình', userId: null, score: 1, result: 'loss' },
    ],
  })

  const logLines = () => {
    const lines: string[] = []
    return { lines, logger: (event: string, fields: Record<string, unknown> = {}) => void lines.push(JSON.stringify({ event, ...fields })) }
  }

  test('the real retry schedule is 5 s, 30 s, 2 min', () => {
    expect(RETRY_DELAYS_MS).toEqual([5_000, 30_000, 120_000])
  })

  test('posts the canonical record with the bearer token and stops at the first 200', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const logs = logLines()
    const client = createAccountClient({
      url: 'http://account.test:3022/',
      token: 'tok-secret',
      logger: logs.logger,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init })
        return Response.json({ status: 'created' })
      }) as unknown as typeof fetch,
    })
    client.record(record(), 'ABCD')
    await until(() => client.pending(), (n) => n === 0)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('http://account.test:3022/api/account/internal/matches')
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer tok-secret')
    expect(JSON.parse(calls[0]?.init.body as string)).toMatchObject({ roomKey: 'room-key-0001' })
    expect(logs.lines.join('\n')).not.toMatch(/tok-secret|Riêng Tư|Bình|user_secret|room-key-0001/)
  })

  test('network errors and 5xx retry, then it succeeds', async () => {
    let attempts = 0
    const client = createAccountClient({
      url: 'http://account.test',
      token: 'tok',
      retryDelaysMs: [5, 5, 5],
      fetch: (async () => {
        attempts += 1
        if (attempts === 1) throw new TypeError('connection refused')
        if (attempts === 2) return new Response('down', { status: 503 })
        return Response.json({ status: 'created' })
      }) as unknown as typeof fetch,
    })
    client.record(record(), 'ABCD')
    await until(() => client.pending(), (n) => n === 0)
    expect(attempts).toBe(3)
  })

  test('after the last retry it logs account-record-dropped and gives up', async () => {
    let attempts = 0
    const logs = logLines()
    const client = createAccountClient({
      url: 'http://account.test',
      token: 'tok-secret',
      retryDelaysMs: [5, 5, 5],
      logger: logs.logger,
      fetch: (async () => {
        attempts += 1
        throw new TypeError('connection refused')
      }) as unknown as typeof fetch,
    })
    client.record(record(), 'ABCD')
    await until(() => client.pending(), (n) => n === 0)
    expect(attempts).toBe(4)
    const all = logs.lines.join('\n')
    expect(all).toContain('account-record-dropped')
    expect(all).not.toMatch(/tok-secret|Riêng Tư|Bình|user_secret/)
    await sleep(40)
    expect(attempts).toBe(4)
  })

  test.each([400, 401, 403, 404])('a %d is not retried: the record is dropped at once', async (status) => {
    let attempts = 0
    const logs = logLines()
    const client = createAccountClient({
      url: 'http://account.test',
      token: 'tok',
      retryDelaysMs: [5, 5, 5],
      logger: logs.logger,
      fetch: (async () => {
        attempts += 1
        return new Response('no', { status })
      }) as unknown as typeof fetch,
    })
    client.record(record(), 'ABCD')
    await until(() => client.pending(), (n) => n === 0)
    await sleep(40)
    expect(attempts).toBe(1)
    expect(logs.lines.join('\n')).toContain('account-record-dropped')
  })

  test('stop cancels waiting retries', async () => {
    let attempts = 0
    const client = createAccountClient({
      url: 'http://account.test',
      token: 'tok',
      retryDelaysMs: [30],
      fetch: (async () => {
        attempts += 1
        throw new TypeError('down')
      }) as unknown as typeof fetch,
    })
    client.record(record(), 'ABCD')
    await until(() => attempts, (n) => n === 1)
    client.stop()
    await sleep(80)
    expect(attempts).toBe(1)
    expect(client.pending()).toBe(0)
  })
})

// ---------------------------------------------------------------- rooms + a real account service

describe('rooms with a real account service', () => {
  const TICKET_PLAYERS = { signedIn: 'Mai (đăng nhập)', guest: 'Khách Bình' }

  async function ticketFor(account: Awaited<ReturnType<typeof bootAccount>>, cookie: string): Promise<string> {
    const res = await callAccount(account, '/api/account/ticket', { method: 'POST', cookie })
    expect(res.status).toBe(200)
    return ((await res.json()) as { ticket: string }).ticket
  }

  async function playBet(server: RunningServer, ticket: string) {
    const code = await newRoom(server, BET)
    const host = await connect(server, code)
    const guest = await connect(server, code)
    await seat(host, TICKET_PLAYERS.signedIn, { ticket })
    await seat(guest, TICKET_PLAYERS.guest)
    await host.view()
    guest.send({ type: 'agree', ageAffirmed: true })
    await host.view()
    await guest.view()
    host.send({ type: 'start' })
    const viewHost = await host.view()
    const viewGuest = await guest.view()
    return playToTheEnd(host, guest, viewHost, viewGuest)
  }

  const historyOf = async (account: Awaited<ReturnType<typeof bootAccount>>, cookie: string): Promise<MatchHistoryPage> =>
    (await (await callAccount(account, '/api/account/matches', { cookie })).json()) as MatchHistoryPage

  test('a Friendly Bet with one signed-in seat and one guest lands in the history, and the guest row has no user', async () => {
    const account = await bootAccount()
    const me = await mintSession(account)
    const logs: string[] = []
    const server = boot(
      { logger: (event, fields = {}) => void logs.push(JSON.stringify({ event, ...fields })) },
      { ticketSecret: TICKET_SECRET, accountUrl: account.url, accountToken: INTERNAL_TOKEN },
    )
    const ticket = await ticketFor(account, me.cookie)
    const final = await playBet(server, ticket)
    expect(final.a.status).toBe('finished')
    expect(final.b.status).toBe('finished')

    const page = await until(() => historyOf(account, me.cookie), (p) => p.matches.length === 1)
    expect(page.matches).toHaveLength(1)
    expect(page.matches[0]).toMatchObject({
      venue: 'beer-house',
      table: 'T07',
      reason: 'completed',
      rewardMode: 'friendly-bet',
      rewardText: 'Người thua mời nước',
    })
    expect(page.matches[0]?.players).toMatchObject([
      { nickname: TICKET_PLAYERS.signedIn, result: 'win', me: true },
      { nickname: TICKET_PLAYERS.guest, result: 'loss', me: false },
    ])
    expect(account.db.query('SELECT nickname, user_id FROM match_player WHERE seat = 1').get()).toEqual({
      nickname: TICKET_PLAYERS.guest,
      user_id: null,
    })
    expect(account.db.query('SELECT user_id FROM match_player WHERE seat = 0').get()).toEqual({ user_id: me.userId })

    const all = logs.join('\n')
    for (const secret of [INTERNAL_TOKEN, ticket, me.userId, me.cookie, TICKET_PLAYERS.signedIn, TICKET_PLAYERS.guest, 'Người thua mời nước']) {
      expect(all).not.toContain(secret)
    }
  })

  test('the account service down: the game finishes, and the record arrives once it returns', async () => {
    const account = await bootAccount()
    const me = await mintSession(account)
    let down = true
    let attempts = 0
    const flaky = (async (url: string, init: RequestInit) => {
      attempts += 1
      if (down) throw new TypeError('connection refused')
      return fetch(url, init)
    }) as unknown as typeof fetch
    const records = createAccountClient({ url: account.url, token: INTERNAL_TOKEN, retryDelaysMs: [60, 120, 240], fetch: flaky })
    const server = boot({ records }, { ticketSecret: TICKET_SECRET })
    const final = await playBet(server, await ticketFor(account, me.cookie))
    expect(final.a.status).toBe('finished')
    expect(final.b.status).toBe('finished')

    await until(() => attempts, (n) => n >= 1)
    expect((await historyOf(account, me.cookie)).matches).toEqual([])
    down = false
    const page = await until(() => historyOf(account, me.cookie), (p) => p.matches.length === 1)
    expect(page.matches).toHaveLength(1)
    expect(attempts).toBeGreaterThan(1)
  })

  test('a duplicate post (the same room twice) stores one record', async () => {
    const account = await bootAccount()
    const me = await mintSession(account)
    const recorder = new FakeRecorder()
    const server = boot({ records: recorder }, { ticketSecret: TICKET_SECRET })
    await playBet(server, await ticketFor(account, me.cookie))
    const record = recorder.records[0]?.record as MatchRecordInput
    const send = () =>
      callAccount(account, '/api/account/internal/matches', {
        method: 'POST',
        headers: { authorization: `Bearer ${INTERNAL_TOKEN}` },
        body: record,
      })
    expect(await (await send()).json()).toEqual({ status: 'created' })
    expect(await (await send()).json()).toEqual({ status: 'duplicate' })
    expect((await historyOf(account, me.cookie)).matches).toHaveLength(1)
  })

  test('the account service gone for good: the game finishes and account-record-dropped is logged', async () => {
    const dead = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('x') })
    const deadUrl = `http://127.0.0.1:${dead.port}`
    await dead.stop(true)
    const logs: string[] = []
    const logger = (event: string, fields: Record<string, unknown> = {}) => void logs.push(JSON.stringify({ event, ...fields }))
    const records = createAccountClient({
      url: deadUrl,
      token: INTERNAL_TOKEN,
      retryDelaysMs: [10, 10, 10],
      logger: logger as never,
      timeoutMs: 500,
    })
    const server = boot({ records, logger: logger as never })
    const { a, b, viewA, viewB } = await startedRoom(server, BET)
    const final = await playToTheEnd(a, b, viewA, viewB)
    expect(final.a.status).toBe('finished')
    await until(() => logs.join('\n'), (text) => text.includes('account-record-dropped'))
    const all = logs.join('\n')
    expect(all).toContain('account-record-dropped')
    for (const secret of [INTERNAL_TOKEN, 'Binh', 'Người thua mời nước']) expect(all).not.toContain(secret)
  })
})
