import {
  DEFAULT_ROOM_LANGUAGES,
  agreeChallenge,
  buildMatchRecord,
  createRoom,
  endAbandoned,
  errorMessage,
  expireRooms,
  isDemoLanguage,
  isRoomCode,
  joinRoom,
  leaveRoom,
  listOpenRooms,
  parseClientMessage,
  serialize,
  setChallenge,
  setConnected,
  startRoom,
  submitMove,
  viewFor,
  type AvatarId,
  type ChallengeInput,
  type ClientMessage,
  type JoinMessage,
  type Random,
  type Room,
  type RoomEngine,
  type RoomError,
  type RoomListing,
  type RoomMove,
  type RoomResult,
  type ServerMessage,
} from '@/core'
import type { MatchRecorder } from './account-client'
import type { DictionaryStore } from './dictionaries'
import { silentLogger, type Logger } from './logger'
import type { TicketVerifier } from './ticket-verifier'

/**
 * In-memory rooms store and the rules of the wire protocol. Transport-neutral:
 * a socket is a `Connection` (`send` / `close`). All room changes are the pure
 * commands of `src/core/rooms`; this file only stores rooms, fans snapshots out
 * to the seats, applies limits and runs the expiry sweep.
 *
 * Commands run synchronously, so moves in one room are applied one at a time
 * (the `base` version guards stale clients and double taps).
 */

export interface Connection {
  send(text: string): void
  close(code?: number, reason?: string): void
}

/** Who a new seat belongs to: resolved from a verified ticket, or a guest. */
interface Identity {
  readonly userId: string | null
  readonly avatar: AvatarId | null
}

/** Close codes (application range 4000+). */
export const CLOSE_NORMAL = 1000
export const CLOSE_POLICY = 1008
export const CLOSE_REPLACED = 4001
export const CLOSE_JOIN_TIMEOUT = 4002
export const CLOSE_REFUSED = 4003

export interface ServiceLimits {
  /** Messages allowed per socket per `messageWindowMs`. */
  readonly messagesPerWindow: number
  readonly messageWindowMs: number
  /** Room creations allowed per client IP per `createWindowMs`. */
  readonly createsPerWindow: number
  readonly createWindowMs: number
  /** A socket must send `join` within this long. */
  readonly joinTimeoutMs: number
  readonly maxSessionsPerRoom: number
  readonly maxSessions: number
}

export const DEFAULT_LIMITS: ServiceLimits = {
  messagesPerWindow: 20,
  messageWindowMs: 10_000,
  createsPerWindow: 30,
  createWindowMs: 10 * 60_000,
  joinTimeoutMs: 10_000,
  maxSessionsPerRoom: 12,
  maxSessions: 1000,
}

export interface RoomsServiceOptions {
  readonly engine: RoomEngine
  readonly dictionaries: DictionaryStore
  /** CSPRNG in production; seeded in tests. */
  readonly random: Random
  readonly now?: () => number
  readonly logger?: Logger
  readonly limits?: Partial<ServiceLimits>
  /**
   * Verifies join tickets (plan unit A4). Absent when `ACCOUNT_TICKET_SECRET` is
   * not set: a join that carries a ticket is then treated as a guest join.
   */
  readonly tickets?: TicketVerifier
  /**
   * Receives the record of every started game that finishes, is ended or expires
   * (plan unit F2). Absent when the account service is not configured: nothing
   * is posted. Never awaited, so a slow or missing account service cannot delay a game.
   */
  readonly records?: MatchRecorder
}

/** One open socket of a room. */
export interface Session {
  readonly code: string
  /** Seat token; `null` until `join` succeeds. */
  token: string | null
  /** Replaced by a newer socket of the same seat: its close is ignored. */
  detached: boolean
  /** A join is waiting for its ticket check; a second `join` meanwhile is refused. */
  joining: boolean
  /** The socket was dropped (a ticket check that finishes afterwards does nothing). */
  closed: boolean
  windowStart: number
  windowCount: number
  readonly conn: Connection
  joinTimer: ReturnType<typeof setTimeout> | null
}

export type CreateOutcome =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly error: RoomError; readonly kind: 'invalid' | 'busy' | 'rate-limited' }

const invalid = (message: string): CreateOutcome => ({
  ok: false,
  error: { code: 'invalid-message', message },
  kind: 'invalid',
})

const busy = (message: string, kind: 'busy' | 'rate-limited' = 'busy'): CreateOutcome => ({
  ok: false,
  error: { code: 'server-busy', message },
  kind,
})

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export interface RoomsService {
  create(body: unknown, clientKey: string): Promise<CreateOutcome>
  list(venue: string, table?: string | null): RoomListing[]
  /** Registers a socket for room `code`; `null` (and the socket closed) when the room does not exist. */
  open(code: string, conn: Connection): Session | null
  receive(session: Session, frame: unknown): void
  disconnect(session: Session): void
  /** Expiry sweep (also run on a timer by the server). */
  sweep(): void
  stats(): { rooms: number; sessions: number }
  /** Closes every socket (shutdown). */
  closeAll(): void
}

export function createRoomsService(options: RoomsServiceOptions): RoomsService {
  const { engine, dictionaries, random, tickets, records } = options
  const now = options.now ?? Date.now
  const log = options.logger ?? silentLogger
  const limits: ServiceLimits = { ...DEFAULT_LIMITS, ...options.limits }

  const rooms = new Map<string, Room>()
  const sessions = new Map<string, Set<Session>>()
  const creates = new Map<string, number[]>()
  /** Room ids already handed to the poster (pruned when the room is removed). */
  const recorded = new Set<string>()
  let sessionCount = 0

  // ------------------------------------------------------------ helpers

  const send = (session: Session, message: ServerMessage): void => {
    try {
      session.conn.send(serialize(message))
    } catch {
      // The socket is gone; its close handler cleans up.
    }
  }

  const sendError = (session: Session, error: RoomError): void => send(session, errorMessage(error))

  const seatOf = (room: Room, token: string | null): number | null => {
    if (token === null) return null
    return room.players.find((player) => player.token === token)?.seat ?? null
  }

  function sendView(room: Room, session: Session): void {
    const seat = seatOf(room, session.token)
    if (seat !== null) send(session, { type: 'view', view: viewFor(room, seat) })
  }

  function broadcast(room: Room, except?: Session): void {
    for (const session of sessions.get(room.code) ?? []) {
      if (session !== except) sendView(room, session)
    }
  }

  function dropSession(session: Session, code?: number, reason?: string): void {
    session.closed = true
    if (session.joinTimer) clearTimeout(session.joinTimer)
    session.joinTimer = null
    const set = sessions.get(session.code)
    if (set?.delete(session)) sessionCount -= 1
    if (set && set.size === 0) sessions.delete(session.code)
    if (code === undefined) return
    try {
      session.conn.close(code, reason)
    } catch {
      // already closed
    }
  }

  /**
   * Hands the record of a room that really played to the account poster, once per room.
   * `buildMatchRecord` answers `null` for a lobby that never started and for any room
   * that did not end the way its outcome says, so the reason is the outcome's own.
   */
  function recordEnded(room: Room): void {
    if (!records || room.outcome === null || recorded.has(room.id)) return
    const record = buildMatchRecord(room, room.outcome.reason)
    if (record === null) return
    recorded.add(room.id)
    try {
      records.record(record, room.code)
    } catch {
      log('account-record-dropped', { code: room.code, attempts: 0, refused: false })
    }
  }

  /** Stores the new room and logs status transitions (never nicknames or tokens). */
  function commit(prev: Room | null, next: Room): void {
    rooms.set(next.code, next)
    if (prev === null) {
      log('room.created', {
        code: next.code,
        venue: next.venue,
        table: next.table,
        maxPlayers: next.config.maxPlayers,
        languages: next.config.languages.join(','),
      })
      return
    }
    if (prev.status === next.status) return
    if (next.status === 'playing') log('room.started', { code: next.code, players: next.players.length })
    else if (next.status === 'finished') log('room.finished', { code: next.code, version: next.version })
    else if (next.status === 'closed') log('room.closed', { code: next.code, reason: next.closedReason })
    if (next.status === 'finished' || next.status === 'closed') recordEnded(next)
  }

  function withinMessageRate(session: Session): boolean {
    const t = now()
    if (t - session.windowStart >= limits.messageWindowMs) {
      session.windowStart = t
      session.windowCount = 0
    }
    session.windowCount += 1
    return session.windowCount <= limits.messagesPerWindow
  }

  function withinCreateRate(clientKey: string): boolean {
    const t = now()
    const recent = (creates.get(clientKey) ?? []).filter((at) => t - at < limits.createWindowMs)
    if (recent.length >= limits.createsPerWindow) {
      creates.set(clientKey, recent)
      return false
    }
    recent.push(t)
    creates.set(clientKey, recent)
    return true
  }

  // ------------------------------------------------------------ create / list

  async function create(body: unknown, clientKey: string): Promise<CreateOutcome> {
    if (!withinCreateRate(clientKey)) {
      return busy('Too many rooms created from this device. Try again in a few minutes', 'rate-limited')
    }
    if (!isObject(body)) return invalid('Send a JSON object')
    const { venue, table, config, challenge } = body
    if (venue !== undefined && typeof venue !== 'string') return invalid('Venue label is not valid')
    if (table !== undefined && table !== null && typeof table !== 'string') {
      return invalid('Table label is not valid')
    }
    if (config !== undefined && !isObject(config)) return invalid('Room settings are not valid')
    if (challenge !== undefined && !isObject(challenge)) return invalid('Agreement is not valid')
    const { maxPlayers, languages, boardPayload } = config ?? {}
    if (maxPlayers !== undefined && typeof maxPlayers !== 'number') return invalid('Seats must be a number')
    if (boardPayload !== undefined && typeof boardPayload !== 'string') return invalid('Board is not valid')
    if (languages !== undefined && !(Array.isArray(languages) && languages.every((l) => typeof l === 'string'))) {
      return invalid('Languages are not valid')
    }
    const chosen: string[] = languages ?? [...DEFAULT_ROOM_LANGUAGES]

    // Word lists first: a list that cannot be loaded refuses the room (no permissive fallback).
    if (chosen.length > 0 && chosen.every(isDemoLanguage)) {
      try {
        await dictionaries.ensure(chosen)
      } catch (error) {
        log('dictionary.failed', { languages: chosen.join(','), reason: error instanceof Error ? error.name : 'error' })
        return busy('The word list is not available right now. Try again in a few minutes')
      }
    }

    const created = createRoom(
      {
        venue,
        table,
        config: { maxPlayers, languages: chosen, boardPayload },
        // Raw text: `createRoom` cleans it and answers `challenge-invalid` when it cannot be used.
        ...(challenge === undefined ? {} : { challenge: challenge as unknown as ChallengeInput }),
      },
      { now: now(), random, rooms: rooms.values() },
    )
    if (!created.ok) return { ok: false, error: created.error, kind: created.error.code === 'server-busy' ? 'busy' : 'invalid' }
    commit(null, created.room)
    return { ok: true, code: created.room.code }
  }

  function list(venue: string, table?: string | null): RoomListing[] {
    return listOpenRooms(rooms.values(), venue, { table })
  }

  // ------------------------------------------------------------ sockets

  function open(code: string, conn: Connection): Session | null {
    const session: Session = {
      code,
      token: null,
      detached: false,
      joining: false,
      closed: false,
      windowStart: now(),
      windowCount: 0,
      conn,
      joinTimer: null,
    }
    if (sessionCount >= limits.maxSessions || (sessions.get(code)?.size ?? 0) >= limits.maxSessionsPerRoom) {
      sendError(session, { code: 'server-busy', message: 'The server is busy. Try again in a few minutes' })
      conn.close(CLOSE_REFUSED, 'busy')
      return null
    }
    if (!isRoomCode(code) || !rooms.has(code)) {
      sendError(session, { code: 'room-not-found', message: 'Room not found' })
      conn.close(CLOSE_REFUSED, 'room-not-found')
      return null
    }
    let set = sessions.get(code)
    if (!set) sessions.set(code, (set = new Set()))
    set.add(session)
    sessionCount += 1
    session.joinTimer = setTimeout(() => {
      if (session.token === null) dropSession(session, CLOSE_JOIN_TIMEOUT, 'join-timeout')
    }, limits.joinTimeoutMs)
    session.joinTimer.unref?.()
    return session
  }

  /**
   * Guest identity of a join: no account, and at most the avatar id the guest
   * brought along. Also the identity of a join whose ticket cannot be checked
   * because no secret is configured (documented in `server/AGENTS.md`).
   */
  const guestIdentity = (message: JoinMessage): Identity => ({ userId: null, avatar: message.avatarId ?? null })

  function handleJoin(session: Session, message: JoinMessage): void {
    if (session.token !== null || session.joining) {
      sendError(session, { code: 'bad-state', message: 'You have already joined this room' })
      return
    }
    const room = rooms.get(session.code)
    if (!room) {
      sendError(session, { code: 'room-not-found', message: 'Room not found' })
      dropSession(session, CLOSE_REFUSED, 'room-not-found')
      return
    }
    // A seat token needs no ticket: a returning seat keeps the identity it was given.
    const returning = message.token !== undefined && room.players.some((player) => player.token === message.token)
    if (message.ticket === undefined || returning) {
      finishJoin(session, message, guestIdentity(message))
      return
    }
    if (!tickets) {
      log('rooms.ticket.ignored', { code: session.code })
      finishJoin(session, message, guestIdentity(message))
      return
    }
    session.joining = true
    const ticket = message.ticket
    void tickets
      .verify(ticket)
      .catch((): { ok: false } => ({ ok: false }))
      .then((result) => {
        session.joining = false
        if (session.closed) return
        if (!result.ok) {
          // The socket stays open so the client can send `join` again without the ticket (guest).
          sendError(session, { code: 'ticket-invalid', message: 'Your sign-in could not be checked. Try again or join as a guest' })
          return
        }
        finishJoin(session, message, { userId: result.userId, avatar: result.avatar })
      })
      .catch(() => {
        log('rooms.join.failed', { code: session.code })
        sendError(session, { code: 'server-busy', message: 'The server is busy. Try again in a few minutes' })
      })
  }

  function finishJoin(session: Session, message: JoinMessage, identity: Identity): void {
    const room = rooms.get(session.code)
    if (!room) {
      sendError(session, { code: 'room-not-found', message: 'Room not found' })
      dropSession(session, CLOSE_REFUSED, 'room-not-found')
      return
    }
    const result = joinRoom(
      room,
      { nickname: message.nickname, token: message.token, userId: identity.userId, avatar: identity.avatar },
      { now: now(), random },
    )
    if (!result.ok) {
      sendError(session, result.error)
      dropSession(session, CLOSE_REFUSED, result.error.code)
      return
    }

    // A returning seat takes over from its previous socket.
    for (const other of [...(sessions.get(session.code) ?? [])]) {
      if (other !== session && other.token === result.token) {
        other.detached = true
        dropSession(other, CLOSE_REPLACED, 'replaced')
      }
    }
    session.token = result.token
    if (session.joinTimer) clearTimeout(session.joinTimer)
    session.joinTimer = null

    commit(room, result.room)
    send(session, { type: 'joined', token: result.token, view: viewFor(result.room, result.seat) })
    if (result.room !== room) broadcast(result.room, session)
  }

  /** Runs a room command for the session's seat and fans the result out. */
  function apply(session: Session, command: (room: Room, seat: number) => RoomResult): void {
    const room = rooms.get(session.code)
    const seat = room ? seatOf(room, session.token) : null
    if (!room || seat === null) {
      sendError(session, { code: 'bad-state', message: 'Join the room first' })
      return
    }
    const result = command(room, seat)
    if (!result.ok) {
      sendError(session, result.error)
      if (result.error.code === 'stale') sendView(room, session)
      return
    }
    commit(room, result.room)
    broadcast(result.room)
  }

  function handleLeave(session: Session): void {
    const room = rooms.get(session.code)
    const seat = room ? seatOf(room, session.token) : null
    if (!room || seat === null) {
      dropSession(session, CLOSE_NORMAL, 'left')
      return
    }
    const result = leaveRoom(room, seat, now())
    session.token = null // seats may be renumbered; this socket is out of the room
    if (result.ok) {
      commit(room, result.room)
      dropSession(session, CLOSE_NORMAL, 'left')
      broadcast(result.room)
    } else {
      sendError(session, result.error)
      dropSession(session, CLOSE_NORMAL, 'left')
    }
  }

  function receive(session: Session, frame: unknown): void {
    if (session.detached) return
    if (!withinMessageRate(session)) {
      sendError(session, { code: 'invalid-message', message: 'You are sending messages too fast' })
      dropSession(session, CLOSE_POLICY, 'rate-limit')
      return
    }
    const parsed = parseClientMessage(typeof frame === 'string' ? frame : undefined)
    if (!parsed.ok) {
      sendError(session, parsed.error)
      return
    }
    const message = parsed.message
    switch (message.type) {
      case 'ping':
        send(session, { type: 'pong' })
        return
      case 'join':
        handleJoin(session, message)
        return
      case 'leave':
        handleLeave(session)
        return
      case 'start':
        apply(session, (room, seat) => startRoom(room, seat, { now: now(), engine }))
        return
      case 'challenge':
        apply(session, (room, seat) => setChallenge(room, seat, message.challenge, now()))
        return
      case 'agree':
        apply(session, (room, seat) => agreeChallenge(room, seat, { ageAffirmed: message.ageAffirmed }, now()))
        return
      case 'end':
        apply(session, (room, seat) => endAbandoned(room, seat, now()))
        return
      case 'place':
      case 'exchange':
      case 'pass':
        apply(session, (room, seat) => submitMove(room, seat, message as RoomMove, { now: now(), engine }))
        return
    }
  }

  function disconnect(session: Session): void {
    if (session.detached) return
    const room = rooms.get(session.code)
    const seat = room ? seatOf(room, session.token) : null
    dropSession(session)
    if (!room || seat === null) return
    const result = setConnected(room, seat, false, now())
    if (!result.ok) return
    commit(room, result.room)
    if (result.room !== room) broadcast(result.room)
  }

  // ------------------------------------------------------------ sweep

  function sweep(): void {
    const t = now()
    const { rooms: kept, closed, removed } = expireRooms([...rooms.values()], t)
    for (const room of kept) rooms.set(room.code, room)
    for (const room of closed) {
      log('room.closed', { code: room.code, reason: room.closedReason })
      recordEnded(room)
      broadcast(room)
    }
    for (const room of removed) {
      rooms.delete(room.code)
      recorded.delete(room.id)
      for (const session of [...(sessions.get(room.code) ?? [])]) dropSession(session, CLOSE_NORMAL, 'room-ended')
      log('room.removed', { code: room.code, status: room.status })
    }
    for (const [key, times] of creates) {
      const recent = times.filter((at) => t - at < limits.createWindowMs)
      if (recent.length === 0) creates.delete(key)
      else creates.set(key, recent)
    }
  }

  function closeAll(): void {
    for (const set of [...sessions.values()]) {
      for (const session of [...set]) dropSession(session, 1001, 'server-stopping')
    }
  }

  return {
    create,
    list,
    open,
    receive,
    disconnect,
    sweep,
    stats: () => ({ rooms: rooms.size, sessions: sessionCount }),
    closeAll,
  }
}
