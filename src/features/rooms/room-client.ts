import {
  serialize,
  type ChallengeInput,
  type ClientMessage,
  type Letter,
  type Placement,
  type RoomErrorCode,
  type RoomView,
} from '@/core'
import {
  ERROR_SHOWN_MS,
  HEARTBEAT_MS,
  PROBE_MS,
  reconnectDelay,
  STALE_AFTER_MS,
} from './backoff'
import type { TicketResult } from './api'
import { parseServerFrame } from './server-frame'
import type { RoomsStorage } from './storage'
import type { RoomSocket, RoomTransport } from './transport'

/**
 * One player's connection to one room: join with the stored token, heartbeat,
 * reconnect with backoff, keep the latest `RoomView`. Framework-free (React
 * reads it through `useRoomConnection`); the socket and the timers are injected
 * so tests drive it without a network or a clock.
 *
 * The server is the authority: the client never applies a move itself, it sends
 * it and renders the next `view`.
 */

export type ClientPhase =
  /** First connection, no view yet. */
  | 'connecting'
  | 'live'
  /** The socket dropped; retrying (the last view, if any, is kept). */
  | 'reconnecting'
  /** The server refused the join (room not found, full ...). */
  | 'failed'
  /** The room finished or closed and the socket is gone. */
  | 'ended'

export interface ClientIssue {
  readonly code: RoomErrorCode | 'offline'
  /** Plain language, shown to the player. */
  readonly message: string
}

export interface ClientSnapshot {
  readonly phase: ClientPhase
  readonly view: RoomView | null
  /** Last problem (a rejected move, a stale screen ...); clears itself and on the next action. */
  readonly error: ClientIssue | null
  /** Why the join failed (`phase === 'failed'`). */
  readonly fatal: ClientIssue | null
  /** A move was sent and its answer has not arrived yet. */
  readonly busy: boolean
}

export interface Timers {
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  setInterval(callback: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

const browserTimers: Timers = {
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle as number),
  setInterval: (callback, ms) => window.setInterval(callback, ms),
  clearInterval: (handle) => window.clearInterval(handle as number),
}

/** Asks the account service for a fresh room ticket (`fetchRoomTicket` in the app, a stub in tests). */
export type TicketSource = () => Promise<TicketResult>

/** Pause before the one retry of a failed ticket request. */
export const TICKET_RETRY_MS = 300

export interface RoomClientOptions {
  readonly code: string
  /** Sent in `join`; ignored by the server when the token is valid. */
  readonly nickname: string
  readonly transport: RoomTransport
  readonly storage: RoomsStorage
  readonly timers?: Timers
  readonly now?: () => number
  /**
   * Signed-in identity (plan unit A4). Called before the first `join` of a new
   * seat (never on a rejoin by token). `ticket` is sent with the join; `guest`
   * or a second `failed` joins as a guest, so the account service being down
   * never keeps anyone out of a room. Omit it for a plain guest client.
   */
  readonly ticketSource?: TicketSource
}

export interface RoomClient {
  getSnapshot(): ClientSnapshot
  subscribe(listener: () => void): () => void
  /** Opens the connection. Safe to call again after `dispose` (React strict mode). */
  start(): void
  /** Stops reconnecting and closes the socket. */
  dispose(): void
  /** Tries again at once (back online, tab visible again, or "Try again"). */
  retryNow(): void
  /** After the tab was hidden: checks the socket still answers, else reconnects. */
  probe(): void
  startGame(): boolean
  place(placements: readonly Placement[], base: number): boolean
  exchange(letters: readonly Letter[], base: number): boolean
  pass(base: number): boolean
  /** Q3: ends an abandoned game. */
  endGame(): boolean
  /** Host, lobby: replaces the Friendly / Friendly Bet proposal (clears every agreement). */
  proposeChallenge(challenge: ChallengeInput): boolean
  /** Joiner, lobby: accepts the Friendly Bet proposal (needs the 18+ tick). */
  agree(): boolean
  /** Leaves the room for good (forgets the seat). */
  leave(): void
  clearError(): void
}

const FATAL_FORGET_TOKEN: readonly string[] = ['room-not-found', 'room-full', 'bad-state']

const INITIAL: ClientSnapshot = { phase: 'connecting', view: null, error: null, fatal: null, busy: false }

export function createRoomClient(options: RoomClientOptions): RoomClient {
  const { code, transport, storage } = options
  const timers = options.timers ?? browserTimers
  const now = options.now ?? Date.now

  let snapshot: ClientSnapshot = INITIAL
  const listeners = new Set<() => void>()

  let socket: RoomSocket | null = null
  let isOpen = false
  let generation = 0
  let disposed = true
  let attempt = 0
  let lastFrameAt = 0
  let heartbeat: unknown = null
  let reconnectTimer: unknown = null
  let probeTimer: unknown = null
  let errorTimer: unknown = null
  /** Server `ticket-invalid` answers in the current connection attempt. */
  let ticketRefusals = 0

  const set = (patch: Partial<ClientSnapshot>): void => {
    snapshot = { ...snapshot, ...patch }
    for (const listener of [...listeners]) listener()
  }

  const stopTimer = (handle: unknown): null => {
    if (handle !== null) timers.clearTimeout(handle)
    return null
  }

  const stopHeartbeat = (): void => {
    if (heartbeat !== null) timers.clearInterval(heartbeat)
    heartbeat = null
    probeTimer = stopTimer(probeTimer)
  }

  const showError = (issue: ClientIssue | null): void => {
    errorTimer = stopTimer(errorTimer)
    set({ error: issue })
    if (issue) {
      errorTimer = timers.setTimeout(() => {
        errorTimer = null
        set({ error: null })
      }, ERROR_SHOWN_MS)
    }
  }

  const sendRaw = (message: ClientMessage): boolean => {
    if (!socket || !isOpen) return false
    socket.send(serialize(message))
    return true
  }

  /** Forgets the current socket without waiting for its close event. */
  const dropSocket = (): void => {
    generation += 1
    const current = socket
    socket = null
    isOpen = false
    stopHeartbeat()
    current?.close()
  }

  const scheduleReconnect = (): void => {
    reconnectTimer = stopTimer(reconnectTimer)
    set({ phase: 'reconnecting', busy: false })
    const delay = reconnectDelay(attempt)
    attempt += 1
    reconnectTimer = timers.setTimeout(() => {
      reconnectTimer = null
      open()
    }, delay)
  }

  const handleClosed = (): void => {
    socket = null
    isOpen = false
    stopHeartbeat()
    if (disposed || snapshot.phase === 'failed') return
    const status = snapshot.view?.status
    if (status === 'closed' || status === 'finished') {
      set({ phase: 'ended', busy: false })
      return
    }
    scheduleReconnect()
  }

  const handleFrame = (frame: string): void => {
    lastFrameAt = now()
    probeTimer = stopTimer(probeTimer)
    const message = parseServerFrame(frame)
    if (!message || message.type === 'pong') return

    if (message.type === 'error') {
      if (message.code === 'ticket-invalid' && snapshot.view === null && isOpen) {
        // The server refused the ticket but kept the socket: try once with a fresh ticket, then as a guest.
        ticketRefusals += 1
        void sendJoin(generation, ticketRefusals === 1)
        return
      }
      if (snapshot.view === null) {
        if (FATAL_FORGET_TOKEN.includes(message.code)) storage.token.clear(code)
        set({ phase: 'failed', fatal: { code: message.code, message: message.message }, busy: false })
        dropSocket()
        return
      }
      set({ busy: false })
      showError({ code: message.code, message: message.message })
      return
    }

    const { view } = message
    if (message.type === 'joined') storage.token.set(code, message.token)
    if (view.status === 'closed') {
      storage.token.clear(code)
      storage.last.clear()
    } else if (view.status === 'finished') {
      storage.last.clear()
    } else {
      storage.last.set({ code, venue: view.venue, table: view.table })
    }
    attempt = 0
    set({ phase: view.status === 'closed' ? 'ended' : 'live', view, busy: false })
  }

  function startHeartbeat(): void {
    if (!isOpen || heartbeat !== null) return
    lastFrameAt = now()
    heartbeat = timers.setInterval(() => {
      if (now() - lastFrameAt > STALE_AFTER_MS) {
        dropSocket()
        handleClosed()
        return
      }
      sendRaw({ type: 'ping' })
    }, HEARTBEAT_MS)
  }

  /** Sends `join` with the stored token, an optional ticket and the guest avatar id. */
  function sendJoinNow(ticket: string | null): void {
    const token = storage.token.get(code)
    const avatarId = storage.avatar.get()
    sendRaw({
      type: 'join',
      nickname: options.nickname,
      ...(token === null ? {} : { token }),
      ...(ticket === null ? {} : { ticket }),
      ...(avatarId === null ? {} : { avatarId }),
    })
  }

  /**
   * Gets a ticket (one retry after a failure) and sends `join`; with
   * `useTicket` false, or no ticket to be had, joins as a guest. Does nothing if
   * the socket was replaced meanwhile.
   */
  async function sendJoin(mine: number, useTicket: boolean): Promise<void> {
    let ticket: string | null = null
    const source = options.ticketSource
    if (useTicket && source) {
      let result = await source().catch((): TicketResult => ({ kind: 'failed' }))
      if (result.kind === 'failed' && mine === generation) {
        await new Promise<void>((resolve) => timers.setTimeout(resolve, TICKET_RETRY_MS))
        if (mine === generation) result = await source().catch((): TicketResult => ({ kind: 'failed' }))
      }
      if (result.kind === 'ticket') ticket = result.ticket
    }
    if (mine !== generation || !isOpen) return
    sendJoinNow(ticket)
  }

  function open(): void {
    reconnectTimer = stopTimer(reconnectTimer)
    dropSocket()
    const mine = generation
    lastFrameAt = now()
    socket = transport.connect(code, {
      onOpen: () => {
        if (mine !== generation) return
        isOpen = true
        lastFrameAt = now()
        ticketRefusals = 0
        // A seat token needs no ticket: a returning player is already known to the server.
        const wantTicket = options.ticketSource !== undefined && storage.token.get(code) === null
        if (wantTicket) {
          void sendJoin(mine, true).then(startHeartbeat)
        } else {
          sendJoinNow(null)
          startHeartbeat()
        }
      },
      onMessage: (frame) => {
        if (mine === generation) handleFrame(frame)
      },
      onClose: () => {
        if (mine === generation) handleClosed()
      },
    })
  }

  const offline = (): false => {
    showError({ code: 'offline', message: 'You are offline. Reconnecting…' })
    return false
  }

  const sendMove = (message: ClientMessage): boolean => {
    if (snapshot.busy) return false
    if (!isOpen) return offline()
    // Mark busy before sending: a synchronous transport answers inside `sendRaw`.
    showError(null)
    set({ busy: true })
    sendRaw(message)
    return true
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    start() {
      if (!disposed) return
      disposed = false
      attempt = 0
      set({ phase: snapshot.view === null ? 'connecting' : 'reconnecting', fatal: null })
      open()
    },
    dispose() {
      disposed = true
      reconnectTimer = stopTimer(reconnectTimer)
      errorTimer = stopTimer(errorTimer)
      dropSocket()
    },
    retryNow() {
      if (disposed) return
      if (snapshot.phase === 'failed') {
        attempt = 0
        set({ phase: 'connecting', fatal: null })
        open()
        return
      }
      if (snapshot.phase === 'reconnecting' || snapshot.phase === 'connecting') {
        if (isOpen) return
        open()
      }
    },
    probe() {
      if (disposed || !isOpen || probeTimer !== null) return
      sendRaw({ type: 'ping' })
      probeTimer = timers.setTimeout(() => {
        probeTimer = null
        dropSocket()
        handleClosed()
      }, PROBE_MS)
    },
    startGame: () => (sendRaw({ type: 'start' }) ? true : offline()),
    place: (placements, base) => sendMove({ type: 'place', placements: [...placements], base }),
    exchange: (letters, base) => sendMove({ type: 'exchange', letters: [...letters], base }),
    pass: (base) => sendMove({ type: 'pass', base }),
    endGame: () => (sendRaw({ type: 'end' }) ? true : offline()),
    proposeChallenge: (challenge) => (sendRaw({ type: 'challenge', challenge }) ? true : offline()),
    agree: () => (sendRaw({ type: 'agree', ageAffirmed: true }) ? true : offline()),
    leave() {
      sendRaw({ type: 'leave' })
      storage.token.clear(code)
      storage.last.clear()
      disposed = true
      reconnectTimer = stopTimer(reconnectTimer)
      errorTimer = stopTimer(errorTimer)
      dropSocket()
    },
    clearError() {
      if (snapshot.error !== null) showError(null)
    },
  }
}
