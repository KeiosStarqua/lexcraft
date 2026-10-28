import { afterEach, describe, expect, test } from 'bun:test'
import {
  createDefaultBoard,
  createGame,
  createLanguageDictionary,
  createSeededRandom,
  exchangeTiles,
  parseClientMessage,
  passTurn,
  placeMove,
  type ClientMessage,
  type GameState,
  type RoomListing,
  type RoomView,
  type ServerMessage,
} from '@/core'
import { DEFAULT_DICTIONARY_DIR, type ServerConfig } from '../config'
import { createDictionaryStore, createFsWordListSource, type DictionaryStore } from '../dictionaries'
import { startRoomsServer, type RunningServer, type ServerDeps } from '../server'

/**
 * Integration tests for the rooms server (plan R2): a real Bun server on an
 * ephemeral port, real WebSocket clients, a word list of every English
 * two-letter word, and seeded randomness so the single-device engine can be
 * replayed for comparison.
 */

const ORIGIN = 'https://lexcraft.test'
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const PAIRS = [...LETTERS].flatMap((a) => [...LETTERS].map((b) => `${a}${b}`)).join('\n')

const wordSource = async (language: string): Promise<string> => (language === 'en' ? PAIRS : 'AN\nEM')

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 0,
    hostname: '127.0.0.1',
    dev: false,
    allowedOrigins: [ORIGIN],
    dictionaryDir: DEFAULT_DICTIONARY_DIR,
    ...overrides,
  }
}

const running: RunningServer[] = []
const clients: Client[] = []

function boot(deps: ServerDeps = {}, cfg: Partial<ServerConfig> = {}): RunningServer {
  const server = startRoomsServer(config(cfg), {
    dictionaries: createDictionaryStore(wordSource),
    tokenRandom: createSeededRandom(11),
    gameRandom: createSeededRandom(7),
    logger: () => {},
    ...deps,
  })
  running.push(server)
  return server
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.ws.close()
  for (const server of running.splice(0)) await server.stop()
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface CloseInfo {
  code: number
  reason: string
}

class Client {
  readonly ws: WebSocket
  readonly inbox: ServerMessage[] = []
  readonly closed: Promise<CloseInfo>
  private waiter: (() => void) | null = null

  constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener('message', (event) => {
      this.inbox.push(JSON.parse(String(event.data)) as ServerMessage)
      this.waiter?.()
    })
    this.closed = new Promise((resolve) => {
      ws.addEventListener('close', (event) => resolve({ code: event.code, reason: event.reason }))
    })
  }

  send(message: ClientMessage | { type: string; [key: string]: unknown }): void {
    this.ws.send(JSON.stringify(message))
  }

  /** The next message, which must have `type`. */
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

  /** Sends a ping and waits for the pong: everything sent earlier has arrived by then. */
  async sync(): Promise<void> {
    this.send({ type: 'ping' })
    const seen: ServerMessage[] = []
    while (true) {
      const message = this.inbox.shift()
      if (message?.type === 'pong') break
      if (message) seen.push(message)
      else await sleep(10)
    }
    this.inbox.unshift(...seen)
  }
}

/** Bun's `WebSocket` accepts request headers (not in the DOM typings). */
const BunWebSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket

async function connect(server: RunningServer, code: string, origin: string | null = ORIGIN): Promise<Client> {
  const url = `ws://127.0.0.1:${server.port}/api/rooms/${code}/ws`
  const ws = origin === null ? new WebSocket(url) : new BunWebSocket(url, { headers: { Origin: origin } })
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve())
    ws.addEventListener('error', () => reject(new Error('socket failed to open')))
  })
  const client = new Client(ws)
  clients.push(client)
  return client
}

async function createRoom(
  server: RunningServer,
  body: unknown = { venue: 'beer-house', table: 'T07', config: { languages: ['en'] } },
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${server.url}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

async function newRoomCode(server: RunningServer, body?: unknown): Promise<string> {
  const response = await createRoom(server, body)
  expect(response.status).toBe(200)
  return ((await response.json()) as { code: string }).code
}

async function list(server: RunningServer, venue = 'beer-house'): Promise<RoomListing[]> {
  const response = await fetch(`${server.url}/api/rooms?venue=${venue}`)
  expect(response.status).toBe(200)
  return (await response.json()) as RoomListing[]
}

async function join(client: Client, nickname: string, token?: string) {
  client.send(token ? { type: 'join', nickname, token } : { type: 'join', nickname })
  return client.next('joined')
}

/** Two players seated and the game started. */
async function startedGame(server: RunningServer) {
  const code = await newRoomCode(server)
  const a = await connect(server, code)
  const b = await connect(server, code)
  const joinedA = await join(a, 'An')
  const joinedB = await join(b, 'Binh')
  await a.view()
  a.send({ type: 'start' })
  const viewA = await a.view()
  const viewB = await b.view()
  return { code, a, b, joinedA, joinedB, viewA, viewB }
}

// ---------------------------------------------------------------- scripted game

describe('scripted two-player game', () => {
  test('plays create → list → join → start → moves → end, matching the single-device engine', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}$/)

    // Not listed until a host is seated.
    expect(await list(server)).toEqual([])
    const a = await connect(server, code)
    const joinedA = await join(a, 'An')
    expect(joinedA.view).toMatchObject({ status: 'lobby', mySeat: 0, host: 0, venue: 'beer-house', table: 'T07' })
    expect(joinedA.token.length).toBeGreaterThanOrEqual(20)

    const listed = await list(server)
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ code, host: 'An', table: 'T07', seats: 1, maxPlayers: 2, languages: ['en'] })

    const b = await connect(server, code)
    const joinedB = await join(b, 'Binh')
    expect(joinedB.view.mySeat).toBe(1)
    expect((await a.view()).players.map((p) => p.nickname)).toEqual(['An', 'Binh'])
    expect(await list(server)).toEqual([]) // full

    // Only the host starts.
    b.send({ type: 'start' })
    expect((await b.next('error')).code).toBe('not-host')

    // The single-device replay of the same game (same seed, same dictionary).
    let expected: GameState = createGame(
      { players: [{ name: 'An' }, { name: 'Binh' }], languages: ['en'], board: createDefaultBoard() },
      { dictionary: createLanguageDictionary('en', PAIRS), random: createSeededRandom(7) },
    )

    a.send({ type: 'start' })
    let viewA = await a.view()
    let viewB = await b.view()
    expect(viewA.status).toBe('playing')
    expect(viewA.myRack).toEqual(expected.racks[0] ?? [])
    expect(viewB.myRack).toEqual(expected.racks[1] ?? [])
    expect(viewA.game?.bagCount).toBe(expected.bag.length)
    expect(viewA.game?.currentPlayerIndex).toBe(0)

    // Wrong turn.
    b.send({ type: 'pass', base: viewB.version })
    expect((await b.next('error')).code).toBe('not-your-turn')

    // Stale base: error plus a fresh snapshot, nothing for the other seat.
    a.send({ type: 'pass', base: viewA.version - 1 })
    expect((await a.next('error')).code).toBe('stale')
    expect((await a.view()).version).toBe(viewA.version)

    // Illegal word: the engine's message, to the mover only. No two-letter word has three tiles.
    const rack = viewA.myRack
    a.send({
      type: 'place',
      base: viewA.version,
      placements: [
        { x: 7, y: 7, letter: rack[0] as string },
        { x: 8, y: 7, letter: rack[1] as string },
        { x: 9, y: 7, letter: rack[2] as string },
      ],
    })
    const rejected = await a.next('error')
    expect(rejected.code).toBe('invalid-word')
    expect(rejected.message.length).toBeGreaterThan(0)
    await b.sync()
    expect(b.inbox).toEqual([])

    // Legal move.
    const placements = [
      { x: 7, y: 7, letter: rack[0] as string },
      { x: 8, y: 7, letter: rack[1] as string },
    ]
    const placed = placeMove(expected, placements)
    if (!placed.ok) throw new Error(`replay rejected the move: ${placed.error.message}`)
    expected = placed.state
    a.send({ type: 'place', base: viewA.version, placements })
    viewA = await a.view()
    viewB = await b.view()
    for (const view of [viewA, viewB]) {
      expect(view.players.map((p) => p.score)).toEqual(expected.players.map((p) => p.score))
      expect(view.game?.letters).toEqual(expected.letters)
      expect(view.game?.currentPlayerIndex).toBe(1)
      expect(view.game?.lastMove).toContain(`for ${placed.score}`)
    }
    expect(placed.score).toBeGreaterThan(0)
    expect(viewA.myRack).toEqual(expected.racks[0] ?? [])
    expect(viewB.myRack).toEqual(expected.racks[1] ?? [])

    // Exchange (Binh), the replay shares the room's seeded shuffle.
    const swap = [viewB.myRack[0] as string]
    const exchanged = exchangeTiles(expected, swap)
    if (!exchanged.ok) throw new Error('replay rejected the exchange')
    expected = exchanged.state
    b.send({ type: 'exchange', letters: swap, base: viewB.version })
    viewA = await a.view()
    viewB = await b.view()
    expect(viewB.myRack).toEqual(expected.racks[1] ?? [])
    expect(viewA.game?.bagCount).toBe(expected.bag.length)
    expect(viewA.game?.currentPlayerIndex).toBe(0)

    // Two passes in a row end the game.
    for (const [mover, other] of [[a, b], [b, a]] as const) {
      const before = mover === a ? viewA : viewB
      const passed = passTurn(expected)
      if (!passed.ok) throw new Error('replay rejected the pass')
      expected = passed.state
      mover.send({ type: 'pass', base: before.version })
      const next = await mover.view()
      const nextOther = await other.view()
      if (mover === a) [viewA, viewB] = [next, nextOther]
      else [viewB, viewA] = [next, nextOther]
    }
    expect(viewA.status).toBe('finished')
    expect(viewB.status).toBe('finished')
    expect(viewA.game?.winners).toEqual(expected.winners)
    expect(viewB.game?.winners).toEqual(expected.winners)
    expect(viewA.players.map((p) => p.score)).toEqual(expected.players.map((p) => p.score))

    a.send({ type: 'pass', base: viewA.version })
    expect((await a.next('error')).code).toBe('bad-state')
  })

  test('opponent racks, the bag and tokens never reach a phone', async () => {
    const server = boot()
    const { a, joinedB, viewA, viewB, joinedA } = await startedGame(server)
    await a.sync()
    const serializedA = JSON.stringify(viewA)
    expect(serializedA).not.toContain(joinedA.token)
    expect(serializedA).not.toContain(joinedB.token)
    expect(viewA.game).not.toHaveProperty('bag')
    expect(viewA.game).not.toHaveProperty('racks')
    expect(viewA.game?.rackCounts).toEqual([7, 7])
    expect(viewB.myRack).not.toEqual(viewA.myRack)
  })
})

// ---------------------------------------------------------------- reconnect

describe('reconnect', () => {
  test('a dropped seat rejoins by token and gets the same view', async () => {
    const server = boot()
    const { code, a, b, joinedB, viewB } = await startedGame(server)

    b.ws.close()
    const dropped = await a.view()
    expect(dropped.players[1]?.connected).toBe(false)
    expect(dropped.players[1]?.disconnectedAt).not.toBeNull()

    const b2 = await connect(server, code)
    const rejoined = await join(b2, 'ignored', joinedB.token)
    expect(rejoined.token).toBe(joinedB.token)
    expect(rejoined.view).toEqual({ ...viewB, version: rejoined.view.version })
    expect(rejoined.view.version).toBeGreaterThan(viewB.version)
    expect((await a.view()).players[1]?.connected).toBe(true)
  })

  test('a second socket for the same seat replaces the first', async () => {
    const server = boot()
    const { code, b, joinedB } = await startedGame(server)
    const b2 = await connect(server, code)
    await join(b2, 'x', joinedB.token)
    expect((await b.closed).code).toBe(4001)
  })

  test('a bad token is refused in a started game', async () => {
    const server = boot()
    const { code, joinedB } = await startedGame(server)
    const intruder = await connect(server, code)
    intruder.send({ type: 'join', nickname: 'Eve', token: 'NOTAREALTOKEN' })
    expect((await intruder.next('error')).code).toBe('room-full')
    expect((await intruder.closed).code).toBe(4003)

    // A token from another room does not work either.
    const other = await startedGame(server)
    const intruder2 = await connect(server, code)
    intruder2.send({ type: 'join', nickname: 'Eve', token: other.joinedA.token })
    expect((await intruder2.next('error')).code).toBe('room-full')
    expect(joinedB.token).not.toBe(other.joinedA.token)
  })

  test('the lobby fills, then refuses a third guest', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    for (const name of ['An', 'Binh']) await join(await connect(server, code), name)
    const third = await connect(server, code)
    third.send({ type: 'join', nickname: 'Chi' })
    expect((await third.next('error')).code).toBe('room-full')
  })

  test('an unknown room code answers room-not-found; a malformed one is a 404', async () => {
    const server = boot()
    const ghost = await connect(server, 'ZZZZ')
    expect((await ghost.next('error')).code).toBe('room-not-found')
    await expect(connect(server, 'nope')).rejects.toThrow()
  })

  test('leave: a guest frees the seat, the host closes the lobby', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    const b = await connect(server, code)
    await join(a, 'An')
    await join(b, 'Binh')
    await a.view()
    b.send({ type: 'leave' })
    expect((await b.closed).code).toBe(1000)
    expect((await a.view()).players).toHaveLength(1)
    a.send({ type: 'leave' })
    await a.closed
    expect(await list(server)).toEqual([])
  })
})

// ---------------------------------------------------------------- origin

describe('origin check', () => {
  test('a foreign or missing Origin is refused, the configured one accepted', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    await expect(connect(server, code, 'https://evil.example')).rejects.toThrow()
    await expect(connect(server, code, null)).rejects.toThrow()
    await expect(connect(server, code, `${ORIGIN}.evil.example`)).rejects.toThrow()
    const ok = await connect(server, code, ORIGIN)
    expect((await join(ok, 'An')).view.status).toBe('lobby')
  })

  test('a foreign Origin cannot create rooms; no Origin (curl) can', async () => {
    const server = boot()
    expect((await createRoom(server, undefined, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await createRoom(server, undefined, { origin: ORIGIN })).status).toBe(200)
  })

  test('dev mode also accepts the Vite dev origin', async () => {
    const server = boot({}, { dev: true })
    const code = await newRoomCode(server)
    const ok = await connect(server, code, 'http://localhost:3000')
    expect((await join(ok, 'An')).view.status).toBe('lobby')
  })
})

// ---------------------------------------------------------------- limits

describe('limits', () => {
  test('a frame over 8 KB closes the socket', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    a.ws.send('x'.repeat(9 * 1024))
    // Bun drops the connection (1009 on the wire, 1006 as the client sees it).
    expect([1006, 1009]).toContain((await a.closed).code)
  })

  test('a malformed or oversize-by-field message gets an error, not a crash', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    a.ws.send('not json')
    expect((await a.next('error')).code).toBe('invalid-message')
    a.send({ type: 'launch-missiles' })
    expect((await a.next('error')).code).toBe('invalid-message')
    a.send({ type: 'start' })
    expect((await a.next('error')).code).toBe('bad-state') // not joined yet
  })

  test('more than 20 messages in 10 s closes the socket', async () => {
    const server = boot()
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    for (let i = 0; i < 25; i += 1) a.send({ type: 'ping' })
    const closed = await a.closed
    expect(closed.code).toBe(1008)
    expect(a.inbox.some((m) => m.type === 'error')).toBe(true)
  })

  test('a socket that never joins is closed', async () => {
    const server = boot({ limits: { joinTimeoutMs: 60 } })
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    expect((await a.closed).code).toBe(4002)
  })

  test('the 31st room creation from one client in 10 minutes is refused (429)', async () => {
    const server = boot()
    const headers = { 'cf-connecting-ip': '203.0.113.9' }
    for (let i = 0; i < 30; i += 1) expect((await createRoom(server, undefined, headers)).status).toBe(200)
    const overLimit = await createRoom(server, undefined, headers)
    expect(overLimit.status).toBe(429)
    expect(((await overLimit.json()) as { error: { code: string } }).error.code).toBe('server-busy')
    // Another client is unaffected.
    expect((await createRoom(server, undefined, { 'cf-connecting-ip': '203.0.113.10' })).status).toBe(200)
  })

  test('the 201st live room is refused with server-busy (503)', async () => {
    const server = boot({ limits: { createsPerWindow: 1000 } })
    for (let i = 0; i < 200; i += 1) {
      const outcome = await server.service.create({ config: { languages: ['en'] } }, 'k')
      expect(outcome.ok).toBe(true)
    }
    const response = await createRoom(server, { config: { languages: ['en'] } })
    expect(response.status).toBe(503)
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe('server-busy')
  })

  test('bad create bodies are 400s', async () => {
    const server = boot({ limits: { createsPerWindow: 1000 } })
    for (const body of [
      { venue: 'Bad Venue' },
      { table: 'way-too-long-table' },
      { config: { maxPlayers: 9 } },
      { config: { languages: ['fr'] } },
      { config: { languages: [] } },
      { config: { maxPlayers: 'two' } },
      { config: { boardPayload: 'not-a-board' } },
      [1, 2],
    ]) {
      const response = await createRoom(server, body)
      expect(response.status).toBe(400)
    }
    const raw = await fetch(`${server.url}/api/rooms`, { method: 'POST', body: '{nope' })
    expect(raw.status).toBe(400)
    const big = await fetch(`${server.url}/api/rooms`, { method: 'POST', body: 'x'.repeat(5000) })
    expect(big.status).toBe(413)
  })
})

// ---------------------------------------------------------------- http + engine + expiry

describe('http', () => {
  test('healthz answers ok; unknown paths are 404; the list needs a valid venue', async () => {
    const server = boot()
    const health = await fetch(`${server.url}/api/healthz`)
    expect(health.status).toBe(200)
    expect(await health.text()).toBe('ok')
    expect((await fetch(`${server.url}/api/nothing`)).status).toBe(404)
    expect((await fetch(`${server.url}/`)).status).toBe(404)
    expect((await fetch(`${server.url}/api/rooms?venue=Bad%20Venue`)).status).toBe(400)
    expect((await fetch(`${server.url}/api/rooms`, { method: 'DELETE' })).status).toBe(405)
  })

  test('the list is per venue and puts the guest’s table first', async () => {
    const server = boot()
    const mk = async (venue: string, table: string, host: string) => {
      const code = await newRoomCode(server, { venue, table, config: { languages: ['en'] } })
      await join(await connect(server, code), host)
      return code
    }
    const other = await mk('beer-house', 'T01', 'Ann')
    const mine = await mk('beer-house', 'T07', 'Bao')
    await mk('somewhere-else', 'T07', 'Cuc')
    const response = await fetch(`${server.url}/api/rooms?venue=beer-house&table=T07`)
    const rows = (await response.json()) as RoomListing[]
    expect(rows.map((row) => row.code)).toEqual([mine, other])
  })

  test('a word list that cannot be loaded refuses room creation', async () => {
    const broken: DictionaryStore = createDictionaryStore(async () => {
      throw new Error('disk gone')
    })
    const server = boot({ dictionaries: broken })
    const response = await createRoom(server)
    expect(response.status).toBe(503)
    expect(await list(server)).toEqual([])
    expect(server.service.stats().rooms).toBe(0)
  })

  test('the committed en and vi word lists load from DICTIONARY_DIR', async () => {
    const store = createDictionaryStore(createFsWordListSource(DEFAULT_DICTIONARY_DIR))
    const server = boot({ dictionaries: store })
    const code = await newRoomCode(server, { config: { languages: ['en', 'vi'] } })
    const a = await connect(server, code)
    const b = await connect(server, code)
    await join(a, 'An')
    await join(b, 'Binh')
    await a.view()
    a.send({ type: 'start' })
    const view = await a.view()
    expect(view.status).toBe('playing')
    expect(view.config.languages).toEqual(['en', 'vi'])
    // A nonsense word is rejected by the real list.
    a.send({
      type: 'place',
      base: view.version,
      placements: [
        { x: 7, y: 7, letter: view.myRack[0] as string },
        { x: 8, y: 7, letter: view.myRack[0] as string },
        { x: 9, y: 7, letter: view.myRack[0] as string },
      ],
    })
    const message = await a.next('error')
    expect(['invalid-word', 'letter-not-in-rack']).toContain(message.code)
  })
})

describe('expiry', () => {
  test('a lobby idle for 30 minutes closes, then disappears 10 minutes later', async () => {
    let clock = 1_700_000_000_000
    const server = boot({ now: () => clock })
    const code = await newRoomCode(server)
    const a = await connect(server, code)
    await join(a, 'An')

    clock += 31 * 60_000
    server.service.sweep()
    const closed = await a.view()
    expect(closed.status).toBe('closed')
    expect(closed.closedReason).toBe('expired')
    expect(await list(server)).toEqual([])

    clock += 11 * 60_000
    server.service.sweep()
    expect((await a.closed).code).toBe(1000)
    expect(server.service.stats().rooms).toBe(0)
  })

  test('Q3: End game works only after 5 minutes disconnected', async () => {
    let clock = 1_700_000_000_000
    const server = boot({ now: () => clock })
    const { a, b } = await startedGame(server)
    b.ws.close()
    const dropped = await a.view()

    a.send({ type: 'end' })
    expect((await a.next('error')).code).toBe('bad-state')

    clock += 5 * 60_000
    a.send({ type: 'end' })
    const closed = await a.view()
    expect(closed.status).toBe('closed')
    expect(closed.closedReason).toBe('abandoned')
    expect(closed.version).toBeGreaterThan(dropped.version)
  })
})
