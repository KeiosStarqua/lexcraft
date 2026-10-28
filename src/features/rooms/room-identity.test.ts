import { describe, expect, test } from 'bun:test'
import { createAvatarId, type AvatarId } from '@/core'
import type { TicketResult } from './api'
import { createFakeRoomServer, type FakeTicketVerifier } from './fake-transport'
import { createRoomClient, TICKET_RETRY_MS, type Timers, type TicketSource } from './room-client'
import { createMemoryStore, createRoomsStorage, GUEST_AVATAR_KEY, type KeyValueStore, type RoomsStorage } from './storage'

/** Identity of the rooms client (plan unit A4), against the fake room server. */

const AVATAR = createAvatarId(new Uint8Array(16).fill(5))
const GUEST_AVATAR = createAvatarId(new Uint8Array(16).fill(6))
const GOOD = 'ticket-for-minh'

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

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

/** A fake server whose only valid ticket is `GOOD` (Minh, with `AVATAR`); `checked` records every ticket it saw. */
function serverWithTickets() {
  const checked: string[] = []
  const verifyTicket: FakeTicketVerifier = (ticket) => {
    checked.push(ticket)
    return ticket === GOOD ? { userId: 'user_minh', avatar: AVATAR } : null
  }
  const server = createFakeRoomServer({ verifyTicket })
  return { server, checked }
}

/** A ticket source that plays `results` in order (the last one repeats) and counts its calls. */
function sourceOf(...results: (TicketResult | 'throw')[]): TicketSource & { calls: number } {
  const source = (async () => {
    const result = results[Math.min(source.calls, results.length - 1)] as TicketResult | 'throw'
    source.calls += 1
    if (result === 'throw') throw new Error('network')
    return result
  }) as TicketSource & { calls: number }
  source.calls = 0
  return source
}

const ticketResult = (ticket: string): TicketResult => ({ kind: 'ticket', ticket })
const FAILED: TicketResult = { kind: 'failed' }
const GUEST: TicketResult = { kind: 'guest' }

function open(
  server: ReturnType<typeof createFakeRoomServer>,
  code: string,
  options: { ticketSource?: TicketSource; storage?: RoomsStorage; local?: KeyValueStore; nickname?: string } = {},
) {
  const clock = createClock()
  const local = options.local ?? createMemoryStore()
  const storage = options.storage ?? createRoomsStorage(local, createMemoryStore())
  const client = createRoomClient({
    code,
    nickname: options.nickname ?? 'Minh',
    transport: server.transport,
    storage,
    timers: clock.timers,
    now: clock.now,
    ...(options.ticketSource ? { ticketSource: options.ticketSource } : {}),
  })
  client.start()
  return { client, clock, storage, local }
}

const seat0 = (server: ReturnType<typeof createFakeRoomServer>, code: string) => server.room(code)?.players[0]

describe('room client: signed-in join', () => {
  test('sends a ticket; the seat is bound to the account and the view shows the ticket avatar', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(ticketResult(GOOD))
    const a = open(server, code, { ticketSource: source })
    await tick()
    expect(checked).toEqual([GOOD])
    expect(seat0(server, code)).toMatchObject({ userId: 'user_minh', avatar: AVATAR, nickname: 'Minh' })
    const snapshot = a.client.getSnapshot()
    expect(snapshot.phase).toBe('live')
    expect(snapshot.view?.players[0]?.avatar).toBe(AVATAR)
    expect(JSON.stringify(snapshot.view)).not.toContain('user_minh')
    a.client.dispose()
  })

  test('a ticket failure retries once, then joins with the second ticket', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(FAILED, ticketResult(GOOD))
    const a = open(server, code, { ticketSource: source })
    await tick()
    expect(source.calls).toBe(1)
    expect(a.client.getSnapshot().view).toBeNull() // waiting for the retry
    a.clock.advance(TICKET_RETRY_MS)
    await tick()
    expect(source.calls).toBe(2)
    expect(checked).toEqual([GOOD])
    expect(seat0(server, code)?.userId).toBe('user_minh')
    a.client.dispose()
  })

  test.each([
    ['failed twice', [FAILED, FAILED]],
    ['throws twice', ['throw', 'throw']],
  ] as const)('a ticket that %s joins as a guest, and only asks twice', async (_name, results) => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(...results)
    const a = open(server, code, { ticketSource: source })
    await tick()
    a.clock.advance(TICKET_RETRY_MS)
    await tick()
    expect(source.calls).toBe(2)
    expect(checked).toEqual([])
    expect(a.client.getSnapshot().phase).toBe('live')
    expect(seat0(server, code)).toMatchObject({ userId: null, avatar: null, nickname: 'Minh' })
    a.clock.advance(60_000)
    expect(source.calls).toBe(2)
    a.client.dispose()
  })

  test('a guest answer joins at once as a guest with a single request', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(GUEST)
    const a = open(server, code, { ticketSource: source })
    await tick()
    expect(source.calls).toBe(1)
    expect(checked).toEqual([])
    expect(seat0(server, code)?.userId).toBeNull()
    a.client.dispose()
  })

  test('a ticket the server refuses is fetched once more, then the player joins as a guest', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(ticketResult('expired-ticket'))
    const a = open(server, code, { ticketSource: source })
    await tick()
    expect(checked).toEqual(['expired-ticket', 'expired-ticket'])
    expect(source.calls).toBe(2)
    const snapshot = a.client.getSnapshot()
    expect(snapshot.phase).toBe('live') // never "failed": ticket-invalid is not fatal
    expect(snapshot.fatal).toBeNull()
    expect(seat0(server, code)).toMatchObject({ userId: null, nickname: 'Minh' })
    a.client.dispose()
  })

  test('a ticket the server refuses once is replaced by a fresh one that works', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(ticketResult('stale-ticket'), ticketResult(GOOD))
    const a = open(server, code, { ticketSource: source })
    await tick()
    expect(checked).toEqual(['stale-ticket', GOOD])
    expect(seat0(server, code)?.userId).toBe('user_minh')
    a.client.dispose()
  })

  test('a rejoin with a stored seat token asks for no ticket and sends none', async () => {
    const { server, checked } = serverWithTickets()
    const code = server.createRoom()
    const first = open(server, code, { ticketSource: sourceOf(ticketResult(GOOD)) })
    await tick()
    first.client.dispose()

    const source = sourceOf(ticketResult(GOOD))
    const again = open(server, code, { ticketSource: source, storage: first.storage })
    await tick()
    expect(source.calls).toBe(0)
    expect(checked).toEqual([GOOD]) // only the first join
    expect(again.client.getSnapshot().view?.mySeat).toBe(0)
    expect(server.room(code)?.players).toHaveLength(1)
    expect(seat0(server, code)?.userId).toBe('user_minh')
    again.client.dispose()
  })

  test('disposing while the ticket is being fetched never sends the join', async () => {
    const { server } = serverWithTickets()
    const code = server.createRoom()
    const source = sourceOf(FAILED, ticketResult(GOOD))
    const a = open(server, code, { ticketSource: source })
    await tick()
    a.client.dispose()
    a.clock.advance(TICKET_RETRY_MS)
    await tick()
    expect(server.room(code)?.players).toHaveLength(0)
  })

  test('against a server with no ticket secret the ticket is ignored: a guest seat, no error', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = open(server, code, { ticketSource: sourceOf(ticketResult(GOOD)) })
    await tick()
    expect(a.client.getSnapshot().phase).toBe('live')
    expect(seat0(server, code)).toMatchObject({ userId: null, avatar: null })
    a.client.dispose()
  })

  test('a signed-in player and a guest can sit in the same lobby', async () => {
    const { server } = serverWithTickets()
    const code = server.createRoom()
    const a = open(server, code, { ticketSource: sourceOf(ticketResult(GOOD)) })
    await tick()
    const b = open(server, code, { nickname: 'Binh' })
    await tick()
    expect(b.client.getSnapshot().view?.players.map((p) => [p.nickname, p.avatar])).toEqual([
      ['Minh', AVATAR],
      ['Binh', null],
    ])
    expect(a.client.getSnapshot().view?.players).toHaveLength(2)
    a.client.dispose()
    b.client.dispose()
  })
})

describe('room client: guest avatar pass-through', () => {
  const withGuestAvatar = (id: AvatarId | string): KeyValueStore => {
    const local = createMemoryStore()
    local.setItem(GUEST_AVATAR_KEY, JSON.stringify({ id, deleteKey: null }))
    return local
  }

  test('a guest with a stored avatar sends its id and everyone sees it', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = open(server, code, { nickname: 'Binh', local: withGuestAvatar(GUEST_AVATAR) })
    await tick()
    expect(seat0(server, code)).toMatchObject({ userId: null, avatar: GUEST_AVATAR })
    expect(a.client.getSnapshot().view?.players[0]?.avatar).toBe(GUEST_AVATAR)
    a.client.dispose()
  })

  test('a damaged stored record is ignored: the guest sits down without an avatar', async () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const a = open(server, code, { nickname: 'Binh', local: withGuestAvatar('nope') })
    await tick()
    expect(a.client.getSnapshot().phase).toBe('live')
    expect(seat0(server, code)?.avatar).toBeNull()
    a.client.dispose()
  })

  test('the ticket avatar wins over the guest record when signed in', async () => {
    const { server } = serverWithTickets()
    const code = server.createRoom()
    const a = open(server, code, { ticketSource: sourceOf(ticketResult(GOOD)), local: withGuestAvatar(GUEST_AVATAR) })
    await tick()
    expect(seat0(server, code)?.avatar).toBe(AVATAR)
    a.client.dispose()
  })
})
