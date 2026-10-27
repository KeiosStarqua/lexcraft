import { describe, expect, test } from 'bun:test'
import { createSeededRandom, serialize, type ServerMessage } from '@/core'
import { ERROR_SHOWN_MS, HEARTBEAT_MS, PROBE_MS, STALE_AFTER_MS } from './backoff'
import { createFakeRoomServer } from './fake-transport'
import { createRoomClient, type RoomClient, type Timers } from './room-client'
import { parseServerFrame } from './server-frame'
import { createMemoryStore, createRoomsStorage, type RoomsStorage } from './storage'
import type { RoomSocketHandlers, RoomTransport } from './transport'

/** A manual clock so reconnect, heartbeat and error timers are driven by the test. */
function createClock() {
  let time = 1_700_000_000_000
  let nextId = 1
  const tasks = new Map<number, { at: number; every: number | null; run: () => void }>()
  const timers: Timers = {
    setTimeout: (run, ms) => {
      const id = nextId++
      tasks.set(id, { at: time + ms, every: null, run })
      return id
    },
    clearTimeout: (handle) => void tasks.delete(handle as number),
    setInterval: (run, ms) => {
      const id = nextId++
      tasks.set(id, { at: time + ms, every: ms, run })
      return id
    },
    clearInterval: (handle) => void tasks.delete(handle as number),
  }
  return {
    timers,
    now: () => time,
    pending: () => tasks.size,
    advance(ms: number) {
      const end = time + ms
      for (;;) {
        const due = [...tasks.entries()].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        const [id, task] = due
        time = task.at
        if (task.every === null) tasks.delete(id)
        else task.at += task.every
        task.run()
      }
      time = end
    },
  }
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function storageOf(): RoomsStorage {
  return createRoomsStorage(createMemoryStore(), createMemoryStore())
}

function connect(
  server: ReturnType<typeof createFakeRoomServer>,
  code: string,
  nickname: string,
  clock = createClock(),
  storage = storageOf(),
  transport: RoomTransport = server.transport,
): { client: RoomClient; clock: ReturnType<typeof createClock>; storage: RoomsStorage } {
  const client = createRoomClient({ code, nickname, transport, storage, timers: clock.timers, now: clock.now })
  client.start()
  return { client, clock, storage }
}

describe('room client against the fake room server', () => {
  test('host and guest join, the lobby fills, the host starts, both get private racks', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom({ maxPlayers: 2 })
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()

    expect(a.client.getSnapshot().phase).toBe('live')
    expect(a.client.getSnapshot().view?.players.map((p) => p.nickname)).toEqual(['An', 'Binh'])
    expect(b.client.getSnapshot().view?.mySeat).toBe(1)
    expect(a.storage.token.get(code)).not.toBeNull()
    expect(a.storage.last.get()?.code).toBe(code)

    a.client.startGame()
    const viewA = a.client.getSnapshot().view
    const viewB = b.client.getSnapshot().view
    expect(viewA?.status).toBe('playing')
    expect(viewA?.myRack.length).toBe(7)
    expect(viewB?.myRack.length).toBe(7)
    expect(JSON.stringify(viewB)).not.toContain(JSON.stringify(viewA?.myRack))
    a.client.dispose()
    b.client.dispose()
  })

  test('a move updates both phones; the guest cannot move on the host turn', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    a.client.startGame()

    const version = b.client.getSnapshot().view?.version ?? 0
    b.client.pass(version)
    expect(b.client.getSnapshot().error?.code).toBe('not-your-turn')
    expect(b.client.getSnapshot().busy).toBe(false)

    const rack = a.client.getSnapshot().view?.myRack ?? []
    a.client.place(
      [
        { x: 7, y: 7, letter: rack[0] as string },
        { x: 8, y: 7, letter: rack[1] as string },
      ],
      a.client.getSnapshot().view?.version ?? 0,
    )
    const after = b.client.getSnapshot().view
    expect(after?.game?.currentPlayerIndex).toBe(1)
    expect(after?.game?.letters.filter((l) => l !== null).length).toBe(2)
    expect(after?.game?.lastMove).toContain('An played')
    expect(a.client.getSnapshot().busy).toBe(false)
    a.client.dispose()
    b.client.dispose()
  })

  test('a stale move is rejected with a refreshed view', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    a.client.startGame()
    a.client.pass((a.client.getSnapshot().view?.version ?? 0) - 1)
    expect(a.client.getSnapshot().error?.code).toBe('stale')
    a.client.dispose()
    b.client.dispose()
  })

  test('an unknown room is a fatal join error and forgets nothing it should keep', async () => {
    const server = createFakeRoomServer()
    const a = connect(server, 'ZZZZ', 'An')
    await tick()
    const snapshot = a.client.getSnapshot()
    expect(snapshot.phase).toBe('failed')
    expect(snapshot.fatal?.code).toBe('room-not-found')
    a.client.dispose()
  })

  test('a full room is refused', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom({ maxPlayers: 2 })
    const first = connect(server, code, 'An')
    await tick()
    const second = connect(server, code, 'Binh')
    await tick()
    const third = connect(server, code, 'Chi')
    await tick()
    expect(third.client.getSnapshot().fatal?.code).toBe('room-full')
    for (const c of [first, second, third]) c.client.dispose()
  })

  test('dropped connection: reconnecting, then the same seat and rack come back with the token', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    a.client.startGame()
    const rackBefore = b.client.getSnapshot().view?.myRack

    server.dropConnections(code)
    expect(b.client.getSnapshot().phase).toBe('reconnecting')
    expect(b.client.getSnapshot().view?.myRack).toEqual(rackBefore ?? [])

    b.clock.advance(1000)
    await tick()
    const snapshot = b.client.getSnapshot()
    expect(snapshot.phase).toBe('live')
    expect(snapshot.view?.mySeat).toBe(1)
    expect(snapshot.view?.myRack).toEqual(rackBefore ?? [])
    expect(snapshot.view?.players.find((p) => p.seat === 1)?.connected).toBe(true)
    a.client.dispose()
    b.client.dispose()
  })

  test('reload: a new client with the stored token takes the same seat, not a new one', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    b.client.dispose()
    const reopened = connect(server, code, 'Binh', createClock(), b.storage)
    await tick()
    expect(reopened.client.getSnapshot().view?.mySeat).toBe(1)
    expect(server.room(code)?.players.length).toBe(2)
    a.client.dispose()
    reopened.client.dispose()
  })

  test('backoff: 1 s, 2 s, 4 s between failed attempts, reset after a good join', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    let opens = 0
    let failing = false
    const flaky: RoomTransport = {
      connect(roomCode, handlers: RoomSocketHandlers) {
        opens += 1
        if (failing) {
          queueMicrotask(() => handlers.onClose())
          return { send: () => {}, close: () => {} }
        }
        return server.transport.connect(roomCode, handlers)
      },
    }
    const a = connect(server, code, 'An', createClock(), storageOf(), flaky)
    await tick()
    expect(a.client.getSnapshot().phase).toBe('live')
    expect(opens).toBe(1)

    failing = true
    server.dropConnections(code)
    expect(a.client.getSnapshot().phase).toBe('reconnecting')
    a.clock.advance(999)
    expect(opens).toBe(1)
    a.clock.advance(1)
    await tick()
    expect(opens).toBe(2)
    a.clock.advance(1999)
    await tick()
    expect(opens).toBe(2)
    a.clock.advance(1)
    await tick()
    expect(opens).toBe(3)
    a.clock.advance(3999)
    await tick()
    expect(opens).toBe(3)
    a.clock.advance(1)
    await tick()
    expect(opens).toBe(4)

    failing = false
    a.clock.advance(8000)
    await tick()
    expect(a.client.getSnapshot().phase).toBe('live')
    // Reset: the next drop retries after 1 s again.
    failing = true
    server.dropConnections(code)
    const before = opens
    a.clock.advance(1000)
    await tick()
    expect(opens).toBe(before + 1)
    a.client.dispose()
  })

  test('heartbeat sends a ping every 25 s and a silent socket is dropped', async () => {
    const sent: string[] = []
    const handlersRef: { current: RoomSocketHandlers | null } = { current: null }
    const quiet: RoomTransport = {
      connect(_code, handlers) {
        handlersRef.current = handlers
        queueMicrotask(() => handlers.onOpen())
        return { send: (frame) => void sent.push(frame), close: () => {} }
      },
    }
    const clock = createClock()
    const client = createRoomClient({ code: 'K7QM', nickname: 'An', transport: quiet, storage: storageOf(), timers: clock.timers, now: clock.now })
    client.start()
    await tick()
    expect(JSON.parse(sent[0] ?? '{}').type).toBe('join')
    clock.advance(HEARTBEAT_MS)
    expect(sent.filter((frame) => JSON.parse(frame).type === 'ping').length).toBe(1)
    clock.advance(STALE_AFTER_MS)
    expect(client.getSnapshot().phase).toBe('reconnecting')
    client.dispose()
  })

  test('probe: an unanswered ping after the tab returns forces a reconnect', async () => {
    const sent: string[] = []
    const quiet: RoomTransport = {
      connect(_code, handlers) {
        queueMicrotask(() => handlers.onOpen())
        return { send: (frame) => void sent.push(frame), close: () => {} }
      },
    }
    const clock = createClock()
    const client = createRoomClient({ code: 'K7QM', nickname: 'An', transport: quiet, storage: storageOf(), timers: clock.timers, now: clock.now })
    client.start()
    await tick()
    client.probe()
    expect(sent.filter((frame) => JSON.parse(frame).type === 'ping').length).toBe(1)
    clock.advance(PROBE_MS)
    expect(client.getSnapshot().phase).toBe('reconnecting')
    client.dispose()
  })

  test('errors clear themselves', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    a.client.startGame() // one player only
    expect(a.client.getSnapshot().error?.code).toBe('bad-state')
    a.clock.advance(ERROR_SHOWN_MS)
    expect(a.client.getSnapshot().error).toBeNull()
    a.client.dispose()
  })

  test('leaving the lobby as host closes the room and forgets the token', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    a.client.leave()
    expect(server.room(code)?.status).toBe('closed')
    expect(a.storage.token.get(code)).toBeNull()
    expect(a.storage.last.get()).toBeNull()
  })

  test('a closed room ends the session and clears the stored seat', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    a.client.leave()
    expect(b.client.getSnapshot().view?.status).toBe('closed')
    expect(b.client.getSnapshot().phase).toBe('ended')
    expect(b.storage.token.get(code)).toBeNull()
    b.client.dispose()
  })

  test('a full game to the end ends with the same winners on both phones', async () => {
    const server = createFakeRoomServer({ random: createSeededRandom(11) })
    const code = server.createRoom()
    const a = connect(server, code, 'An')
    await tick()
    const b = connect(server, code, 'Binh')
    await tick()
    a.client.startGame()
    // Solo-pass rule is not involved: two players pass until the engine ends the game.
    for (let turn = 0; turn < 8 && a.client.getSnapshot().view?.status === 'playing'; turn += 1) {
      const view = a.client.getSnapshot().view
      const mover = view?.game?.currentPlayerIndex === 0 ? a : b
      mover.client.pass(view?.version ?? 0)
    }
    const viewA = a.client.getSnapshot().view
    const viewB = b.client.getSnapshot().view
    expect(viewA?.status).toBe('finished')
    expect(viewB?.status).toBe('finished')
    expect(viewA?.game?.winners).toEqual(viewB?.game?.winners ?? [])
    expect(a.client.getSnapshot().phase).toBe('live')
    a.client.dispose()
    b.client.dispose()
  })
})

describe('server frame parsing', () => {
  const view = {
    v: 1,
    code: 'K7QM',
    venue: 'open',
    table: null,
    status: 'lobby',
    closedReason: null,
    version: 1,
    mySeat: 0,
    host: 0,
    config: { maxPlayers: 2, languages: ['vi'] },
    players: [],
    game: null,
    myRack: [],
  }
  test('accepts the four server messages', () => {
    expect(parseServerFrame(serialize({ type: 'pong' }))).toEqual({ type: 'pong' })
    expect(parseServerFrame(JSON.stringify({ type: 'view', view }))?.type).toBe('view')
    expect(parseServerFrame(JSON.stringify({ type: 'joined', token: 'abc', view }))?.type).toBe('joined')
    const error: ServerMessage = { type: 'error', code: 'stale', message: 'The game moved on.' }
    expect(parseServerFrame(JSON.stringify(error))).toEqual(error)
  })
  test('ignores anything malformed without throwing', () => {
    for (const frame of ['', 'nope', '[]', '{"type":"view"}', '{"type":"view","view":{"v":2}}', '{"type":"joined","view":{}}', '{"type":"x"}']) {
      expect(parseServerFrame(frame)).toBeNull()
    }
    expect(parseServerFrame(42)).toBeNull()
  })
})
