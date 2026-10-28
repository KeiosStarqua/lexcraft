import {
  createSeededRandom,
  createStubRoomEngine,
  errorMessage,
  joinRoom,
  leaveRoom,
  agreeChallenge,
  endAbandoned,
  parseClientMessage,
  serialize,
  setChallenge,
  setConnected,
  startRoom,
  submitMove,
  viewFor,
  createRoom,
  type AvatarId,
  type ChallengeInput,
  type Random,
  type Room,
  type RoomEngine,
  type ServerMessage,
} from '@/core'
import type { RoomSocket, RoomSocketHandlers, RoomTransport } from './transport'

/**
 * In-memory stand-in for the rooms server, built on the pure room core. For
 * tests and for developing the UI before (or without) the real server: pass its
 * `transport` to `useRoomConnection` / `RoomPage`. Not imported by production
 * code, so it is not part of the shipped bundle.
 */

export interface FakeRoomServer {
  readonly transport: RoomTransport
  /** Creates an empty lobby and returns its code. */
  createRoom(input?: {
    venue?: string
    table?: string
    maxPlayers?: number
    languages?: string[]
    /** Friendly Bet proposal, as `POST /api/rooms` takes it; absent = plain Friendly. */
    challenge?: ChallengeInput
  }): string
  room(code: string): Room | undefined
  /** Drops every open socket of the room without a goodbye (a network outage). */
  dropConnections(code: string): void
  /** Sets the clock used for `disconnectedAt` and expiry. */
  setNow(now: number): void
}

interface Attached {
  readonly handlers: RoomSocketHandlers
  seat: number | null
  open: boolean
}

/** Test double for the server's ticket check: the identity a ticket stands for, or `null` for an invalid one. */
export type FakeTicketVerifier = (ticket: string) => { userId: string; avatar: AvatarId | null } | null

export function createFakeRoomServer(
  options: {
    random?: Random
    engine?: RoomEngine
    now?: number
    /** Without it the fake behaves like a server with no `ACCOUNT_TICKET_SECRET`: tickets are ignored (guest join). */
    verifyTicket?: FakeTicketVerifier
  } = {},
): FakeRoomServer {
  const random = options.random ?? createSeededRandom(1)
  const engine = options.engine ?? createStubRoomEngine({ random: createSeededRandom(2) })
  let now = options.now ?? 1_700_000_000_000
  const rooms = new Map<string, Room>()
  const sockets = new Map<string, Set<Attached>>()

  const attached = (code: string): Set<Attached> => {
    let set = sockets.get(code)
    if (!set) {
      set = new Set()
      sockets.set(code, set)
    }
    return set
  }

  const sendTo = (socket: Attached, message: ServerMessage): void => {
    if (socket.open) socket.handlers.onMessage(serialize(message))
  }

  const broadcast = (room: Room): void => {
    for (const socket of attached(room.code)) {
      if (socket.seat !== null) sendTo(socket, { type: 'view', view: viewFor(room, socket.seat) })
    }
  }

  const store = (room: Room): void => void rooms.set(room.code, room)

  function handle(code: string, socket: Attached, frame: string): void {
    const parsed = parseClientMessage(frame)
    if (!parsed.ok) return sendTo(socket, errorMessage(parsed.error))
    const message = parsed.message
    const room = rooms.get(code)
    if (!room) return sendTo(socket, { type: 'error', code: 'room-not-found', message: 'Room not found' })
    if (message.type === 'ping') return sendTo(socket, { type: 'pong' })

    if (message.type === 'join') {
      const returning = message.token !== undefined && room.players.some((player) => player.token === message.token)
      let identity: { userId: string | null; avatar: AvatarId | null } = { userId: null, avatar: message.avatarId ?? null }
      if (message.ticket !== undefined && !returning && options.verifyTicket) {
        const verified = options.verifyTicket(message.ticket)
        if (verified === null) {
          return sendTo(socket, { type: 'error', code: 'ticket-invalid', message: 'Your sign-in could not be checked. Try again or join as a guest' })
        }
        identity = verified
      }
      const joined = joinRoom(
        room,
        { nickname: message.nickname, ...(message.token === undefined ? {} : { token: message.token }), ...identity },
        { now, random },
      )
      if (!joined.ok) return sendTo(socket, errorMessage(joined.error))
      socket.seat = joined.seat
      store(joined.room)
      sendTo(socket, { type: 'joined', token: joined.token, view: viewFor(joined.room, joined.seat) })
      broadcast(joined.room)
      return
    }
    if (socket.seat === null) {
      return sendTo(socket, { type: 'error', code: 'bad-state', message: 'Join the room first' })
    }
    const seat = socket.seat
    const result =
      message.type === 'start'
        ? startRoom(room, seat, { now, engine })
        : message.type === 'leave'
          ? leaveRoom(room, seat, now)
          : message.type === 'end'
            ? endAbandoned(room, seat, now)
            : message.type === 'challenge'
              ? setChallenge(room, seat, message.challenge, now)
              : message.type === 'agree'
                ? agreeChallenge(room, seat, message, now)
                : submitMove(room, seat, message, { now, engine })
    if (!result.ok) return sendTo(socket, errorMessage(result.error))
    store(result.room)
    broadcast(result.room)
    if (message.type === 'leave') {
      socket.open = false
      attached(code).delete(socket)
      socket.handlers.onClose()
    }
  }

  const transport: RoomTransport = {
    connect(code, handlers): RoomSocket {
      const socket: Attached = { handlers, seat: null, open: false }
      queueMicrotask(() => {
        socket.open = true
        attached(code).add(socket)
        handlers.onOpen()
      })
      return {
        send: (frame) => {
          if (socket.open) handle(code, socket, frame)
        },
        close: () => {
          if (!socket.open) return
          socket.open = false
          attached(code).delete(socket)
          const room = rooms.get(code)
          if (room && socket.seat !== null) {
            const result = setConnected(room, socket.seat, false, now)
            if (result.ok) {
              store(result.room)
              broadcast(result.room)
            }
          }
        },
      }
    },
  }

  return {
    transport,
    createRoom(input = {}) {
      const created = createRoom(
        {
          venue: input.venue ?? 'beer-house',
          table: input.table ?? null,
          config: { maxPlayers: input.maxPlayers ?? 2, languages: input.languages ?? ['vi'] },
          ...(input.challenge ? { challenge: input.challenge } : {}),
        },
        { now, random, rooms: rooms.values() },
      )
      if (!created.ok) throw new Error(created.error.message)
      store(created.room)
      return created.room.code
    },
    room: (code) => rooms.get(code),
    dropConnections(code) {
      for (const socket of [...attached(code)]) {
        socket.open = false
        attached(code).delete(socket)
        const room = rooms.get(code)
        if (room && socket.seat !== null) {
          const result = setConnected(room, socket.seat, false, now)
          if (result.ok) store(result.room)
        }
        socket.handlers.onClose()
      }
      const room = rooms.get(code)
      if (room) broadcast(room)
    },
    setNow(value) {
      now = value
    },
  }
}
