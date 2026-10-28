import type { AvatarId } from '../account/avatar'
import { FRIENDLY } from '../account/challenge'
import type { MatchReason } from '../account/match-record'
import { decodePlayableBoardShare } from '../board'
import { isDemoLanguage } from '../dictionary'
import type { Random } from '../tiles'
import { allAgreed, computeOutcome, normalizeChallenge, sameChallenge, type ChallengeInput } from './challenge'
import { createRoomCode, createRoomId, createToken } from './code'
import {
  DEFAULT_ROOM_LANGUAGES,
  DEFAULT_ROOM_PLAYERS,
  DEFAULT_VENUE,
  END_GAME_AFTER_MS,
  ENDED_KEEP_MS,
  LOBBY_IDLE_MS,
  MAX_LIVE_ROOMS,
  MAX_NICKNAME_LENGTH,
  MAX_ROOM_PLAYERS,
  MIN_ROOM_PLAYERS,
  PLAYING_ABANDONED_MS,
  TABLE_PATTERN,
  VENUE_PATTERN,
} from './constants'
import { sanitizeNickname, uniqueNickname } from './nickname'
import type {
  MoveSummary,
  Room,
  RoomClosedReason,
  RoomConfig,
  RoomEngine,
  RoomError,
  RoomMove,
  RoomPlayer,
  RoomResult,
} from './types'

/**
 * Room commands. Immutable: every command returns `{ ok: true, room }` (with
 * extras) or `{ ok: false, error }` and never throws for bad input. Time and
 * randomness are injected. A successful change bumps `version` and
 * `updatedAt`; a no-op returns the same room object.
 */

const fail = (code: RoomError['code'], message: string): { ok: false; error: RoomError } => ({
  ok: false,
  error: { code, message },
})

const isLive = (room: Room): boolean => room.status === 'lobby' || room.status === 'playing'

function touch(room: Room, patch: Partial<Room>, now: number): Room {
  return { ...room, ...patch, version: room.version + 1, updatedAt: now }
}

function end(room: Room, status: 'finished' | 'closed', patch: Partial<Room>, now: number): Room {
  return touch(room, { ...patch, status, endedAt: now }, now)
}

/**
 * Closing a started game keeps its outcome (scores survive the dropped engine
 * state); closing a lobby leaves none. `abandoned` is the Q3 End game.
 */
function close(room: Room, reason: RoomClosedReason, now: number): Room {
  const matchReason: MatchReason = reason === 'abandoned' ? 'ended' : 'expired'
  const outcome = room.status === 'playing' && room.game !== null ? computeOutcome(room.game, matchReason) : null
  return end(room, 'closed', { closedReason: reason, game: null, outcome }, now)
}

function playerAt(room: Room, seat: number): RoomPlayer | undefined {
  return room.players.find((player) => player.seat === seat)
}

const notSeated = () => fail('bad-state', 'You are not seated in this room')

// ---------------------------------------------------------------- create

export interface CreateRoomInput {
  /** Defaults to `DEFAULT_VENUE`. */
  readonly venue?: string
  readonly table?: string | null
  readonly config?: {
    readonly maxPlayers?: number
    readonly languages?: readonly string[]
    readonly boardPayload?: string
  }
  /**
   * Friendly Bet proposal (plan 4.2); absent = plain Friendly. A bet needs
   * `maxPlayers === 2` and a description of 1 to 80 characters after sanitising.
   * The age affirmation is the client's gate and the `agree` message's check.
   */
  readonly challenge?: ChallengeInput
}

export interface CreateRoomContext {
  readonly now: number
  readonly random: Random
  /** Every stored room (codes must be unique among them; the live cap counts lobby/playing). */
  readonly rooms: Iterable<Room>
}

function normalizeConfig(input: CreateRoomInput['config']): RoomConfig | RoomError {
  const maxPlayers = input?.maxPlayers ?? DEFAULT_ROOM_PLAYERS
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_ROOM_PLAYERS || maxPlayers > MAX_ROOM_PLAYERS) {
    return {
      code: 'invalid-message',
      message: `Seats must be between ${MIN_ROOM_PLAYERS} and ${MAX_ROOM_PLAYERS}`,
    }
  }
  const requested = input?.languages ?? DEFAULT_ROOM_LANGUAGES
  const languages = [...new Set(requested)]
  if (languages.length === 0 || !languages.every(isDemoLanguage)) {
    return { code: 'invalid-message', message: 'Choose English and/or Vietnamese' }
  }
  const boardPayload = input?.boardPayload
  if (boardPayload === undefined) return { maxPlayers, languages }
  const decoded = decodePlayableBoardShare(boardPayload)
  if (!decoded.ok) return { code: 'invalid-message', message: decoded.error }
  return { maxPlayers, languages, boardPayload }
}

/**
 * Creates an empty lobby. The creator then joins (`joinRoom`) and the first
 * player takes seat 0, the host.
 */
export function createRoom(input: CreateRoomInput, ctx: CreateRoomContext): RoomResult {
  const venue = input.venue ?? DEFAULT_VENUE
  if (!VENUE_PATTERN.test(venue)) return fail('invalid-message', 'Venue label is not valid')
  const table = input.table ?? null
  if (table !== null && !TABLE_PATTERN.test(table)) return fail('invalid-message', 'Table label is not valid')
  const config = normalizeConfig(input.config)
  if ('code' in config) return { ok: false, error: config }
  const challenge = normalizeChallenge(input.challenge ?? FRIENDLY, config.maxPlayers)
  if (!challenge.ok) return fail('challenge-invalid', challenge.error)

  const stored = [...ctx.rooms]
  if (stored.filter(isLive).length >= MAX_LIVE_ROOMS) {
    return fail('server-busy', 'The server is busy. Try again in a few minutes')
  }
  const taken = new Set(stored.map((room) => room.code))
  const code = createRoomCode(ctx.random, (candidate) => taken.has(candidate))
  if (code === null) return fail('server-busy', 'The server is busy. Try again in a few minutes')

  return {
    ok: true,
    room: {
      id: createRoomId(ctx.random),
      code,
      venue,
      table,
      host: 0,
      players: [],
      status: 'lobby',
      pack: 'lexcraft',
      config,
      challenge: challenge.value,
      game: null,
      lastMove: null,
      closedReason: null,
      version: 0,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      startedAt: null,
      endedAt: null,
      outcome: null,
    },
  }
}

// ---------------------------------------------------------------- join

export interface JoinInput {
  readonly nickname: string
  /** Present on a rejoin. */
  readonly token?: string
  /**
   * Identity for a new seat, already resolved by the caller. A ticket is
   * verified by the server (crypto lives there, never in core) and only its
   * result arrives here; a guest passes at most an avatar id. Ignored on a rejoin.
   */
  readonly userId?: string | null
  readonly avatar?: AvatarId | null
}

export type JoinResult = RoomResult<{
  readonly seat: number
  /** Secret; given to the client once, stored in its `localStorage`. */
  readonly token: string
  readonly rejoined: boolean
}>

/**
 * A valid token reattaches its seat in any non-closed room. Without one, a
 * guest takes the next free seat, in `lobby` only. An unknown token in a lobby
 * is treated as no token (a stale token from an expired room that reused the code).
 */
export function joinRoom(
  room: Room,
  input: JoinInput,
  ctx: { readonly now: number; readonly random: Random },
): JoinResult {
  if (room.status === 'closed') return fail('bad-state', 'This room is closed')

  const returning = input.token ? room.players.find((player) => player.token === input.token) : undefined
  if (returning) {
    const next: Room = returning.connected
      ? room
      : touch(
          room,
          {
            players: room.players.map((player) =>
              player === returning ? { ...player, connected: true, disconnectedAt: null } : player,
            ),
          },
          ctx.now,
        )
    return { ok: true, room: next, seat: returning.seat, token: returning.token, rejoined: true }
  }

  if (room.status === 'finished') return fail('bad-state', 'This game is over')
  if (room.status === 'playing') return fail('room-full', 'This game has already started')
  if (room.players.length >= room.config.maxPlayers) return fail('room-full', 'This room is full')

  const cleaned = sanitizeNickname(input.nickname)
  if (cleaned === null) {
    return fail('invalid-message', `Nickname must be 1 to ${MAX_NICKNAME_LENGTH} characters`)
  }
  const nickname = uniqueNickname(cleaned, room.players.map((player) => player.nickname))
  const seat = room.players.length
  const token = createToken(ctx.random)
  const player: RoomPlayer = {
    seat,
    nickname,
    token,
    userId: input.userId ?? null,
    avatar: input.avatar ?? null,
    connected: true,
    disconnectedAt: null,
    joinedAt: ctx.now,
    agreedAt: null,
  }
  return {
    ok: true,
    room: touch(room, { players: [...room.players, player] }, ctx.now),
    seat,
    token,
    rejoined: false,
  }
}

// ---------------------------------------------------------------- leave / connection

/**
 * Lobby: a guest frees the seat (seats stay contiguous), the host closes the
 * room. Playing or finished: the seat is kept (rejoin by token) and marked
 * disconnected, so Q3 applies. Closed: nothing to do.
 */
export function leaveRoom(room: Room, seat: number, now: number): RoomResult {
  if (room.status === 'closed') return { ok: true, room }
  const player = playerAt(room, seat)
  if (!player) return notSeated()
  if (room.status === 'lobby') {
    if (seat === room.host) return { ok: true, room: close(room, 'host-left', now) }
    const players = room.players
      .filter((other) => other.seat !== seat)
      .map((other, index) => ({ ...other, seat: index }))
    return { ok: true, room: touch(room, { players }, now) }
  }
  return setConnected(room, seat, false, now)
}

/** Socket opened or dropped. Ended rooms keep their end time. */
export function setConnected(room: Room, seat: number, connected: boolean, now: number): RoomResult {
  const player = playerAt(room, seat)
  if (!player) return notSeated()
  if (player.connected === connected) return { ok: true, room }
  const players = room.players.map((other) =>
    other === player ? { ...other, connected, disconnectedAt: connected ? null : now } : other,
  )
  const changed: Room = { ...room, players, version: room.version + 1 }
  return { ok: true, room: isLive(room) ? { ...changed, updatedAt: now } : changed }
}

// ---------------------------------------------------------------- challenge (plan 4.2)

/**
 * Host only, lobby only: replaces the Friendly / Friendly Bet proposal. A
 * different proposal clears every seat's agreement; the same one is a no-op.
 * Room administration, not a rule: the room's game config is untouched.
 */
export function setChallenge(room: Room, seat: number, input: ChallengeInput, now: number): RoomResult {
  if (!playerAt(room, seat)) return notSeated()
  if (seat !== room.host) return fail('not-host', 'Only the host can change the agreement')
  if (room.status !== 'lobby') return fail('bad-state', 'The agreement can only change before the game starts')
  const next = normalizeChallenge(input, room.config.maxPlayers)
  if (!next.ok) return fail('challenge-invalid', next.error)
  if (sameChallenge(room.challenge, next.value)) return { ok: true, room }
  const players = room.players.map((player) => (player.agreedAt === null ? player : { ...player, agreedAt: null }))
  return { ok: true, room: touch(room, { challenge: next.value, players }, now) }
}

/**
 * A seat accepts the Friendly Bet proposal. Only for that seat (there is no
 * way to agree for someone else), in the lobby, and only with the age
 * affirmation. The host's proposal already counts, and a repeat is a no-op.
 */
export function agreeChallenge(
  room: Room,
  seat: number,
  input: { readonly ageAffirmed: boolean },
  now: number,
): RoomResult {
  const player = playerAt(room, seat)
  if (!player) return notSeated()
  if (room.status !== 'lobby') return fail('bad-state', 'The agreement is closed once the game starts')
  if (room.challenge.mode !== 'friendly-bet') return fail('bad-state', 'There is no agreement to accept')
  if (input.ageAffirmed !== true) return fail('challenge-invalid', 'Confirm you are 18 or older to agree')
  if (seat === room.host || player.agreedAt !== null) return { ok: true, room }
  const players = room.players.map((other) => (other === player ? { ...other, agreedAt: now } : other))
  return { ok: true, room: touch(room, { players }, now) }
}

// ---------------------------------------------------------------- start

export interface EngineContext {
  readonly now: number
  readonly engine: RoomEngine
}

/** Host only, lobby only, at least 2 players. Deals the game through the engine. */
export function startRoom(room: Room, seat: number, ctx: EngineContext): RoomResult {
  if (!playerAt(room, seat)) return notSeated()
  if (seat !== room.host) return fail('not-host', 'Only the host can start the game')
  if (room.status !== 'lobby') return fail('bad-state', 'The game cannot be started now')
  if (room.players.length < MIN_ROOM_PLAYERS) {
    return fail('bad-state', `At least ${MIN_ROOM_PLAYERS} players are needed to start`)
  }
  if (!allAgreed(room)) {
    return fail('challenge-not-agreed', 'Everyone has to agree to the Friendly Bet before the game starts')
  }
  const started = ctx.engine.start({
    config: room.config,
    playerNames: room.players.map((player) => player.nickname),
  })
  if (!started.ok) return { ok: false, error: started.error }
  return { ok: true, room: touch(room, { status: 'playing', game: started.game, lastMove: null, startedAt: ctx.now }, ctx.now) }
}

// ---------------------------------------------------------------- moves

function describe(name: string, summary: MoveSummary): string {
  switch (summary.kind) {
    case 'place':
      return `${name} played ${summary.words.join(', ')} for ${summary.score}.`
    case 'exchange':
      return `${name} exchanged ${summary.count} ${summary.count === 1 ? 'letter' : 'letters'}.`
    case 'pass':
      return `${name} passed.`
  }
}

/**
 * Applies one move for the seat whose turn it is. Order of checks: seated,
 * playing, `base` equals `version` (else `stale`), the seat's turn, then the
 * engine. A rejected move leaves the room untouched.
 */
export function submitMove(room: Room, seat: number, move: RoomMove, ctx: EngineContext): RoomResult {
  const player = playerAt(room, seat)
  if (!player) return notSeated()
  const game = room.game
  if (room.status !== 'playing' || game === null) return fail('bad-state', 'There is no game in progress')
  if (move.base !== room.version) {
    return fail('stale', 'The game moved on. Your screen was refreshed')
  }
  if (game.currentPlayerIndex !== seat) return fail('not-your-turn', "It's not your turn")

  const result =
    move.type === 'place'
      ? ctx.engine.place(game, move.placements)
      : move.type === 'exchange'
        ? ctx.engine.exchange(game, move.letters)
        : ctx.engine.pass(game)
  if (!result.ok) return { ok: false, error: result.error }

  const patch: Partial<Room> = {
    game: result.game,
    lastMove: describe(player.nickname, result.summary),
  }
  const room2 =
    result.game.status === 'finished'
      ? end(room, 'finished', { ...patch, outcome: computeOutcome(result.game, 'completed') }, ctx.now)
      : touch(room, patch, ctx.now)
  return { ok: true, room: room2 }
}

// ---------------------------------------------------------------- abandoned game (Q3)

/** True when another seat has been disconnected for at least `END_GAME_AFTER_MS`. */
export function canEndGame(room: Room, seat: number, now: number): boolean {
  if (room.status !== 'playing' || !playerAt(room, seat)) return false
  return room.players.some(
    (other) =>
      other.seat !== seat &&
      !other.connected &&
      other.disconnectedAt !== null &&
      now - other.disconnectedAt >= END_GAME_AFTER_MS,
  )
}

/**
 * Q3 (Locked): after a player has been disconnected for 5 minutes, another
 * player may end the game. The room closes with no winner. Room
 * administration, not a Lexcraft rule.
 */
export function endAbandoned(room: Room, seat: number, now: number): RoomResult {
  if (!playerAt(room, seat)) return notSeated()
  if (room.status !== 'playing') return fail('bad-state', 'There is no game in progress')
  if (!canEndGame(room, seat, now)) {
    return fail('bad-state', 'You can end the game once a player has been away for 5 minutes')
  }
  return { ok: true, room: close(room, 'abandoned', now) }
}

// ---------------------------------------------------------------- expiry

export interface ExpireResult {
  /** Surviving rooms in the input order (closed ones are replaced by their closed version). */
  readonly rooms: readonly Room[]
  /** Rooms closed by this sweep (so the server can tell connected sockets). */
  readonly closed: readonly Room[]
  /** Rooms dropped from the store by this sweep. */
  readonly removed: readonly Room[]
}

function lastSeen(room: Room): number | null {
  if (room.players.length === 0 || room.players.some((player) => player.connected)) return null
  return Math.max(...room.players.map((player) => player.disconnectedAt ?? room.updatedAt))
}

/**
 * Sweep (plan section 4): a lobby idle for 30 min closes; a playing room with
 * nobody connected for 2 h closes; finished or closed rooms are removed 10 min
 * after they ended.
 */
export function expireRooms(rooms: readonly Room[], now: number): ExpireResult {
  const kept: Room[] = []
  const closed: Room[] = []
  const removed: Room[] = []
  for (const room of rooms) {
    if (room.status === 'finished' || room.status === 'closed') {
      if (now - (room.endedAt ?? room.updatedAt) >= ENDED_KEEP_MS) removed.push(room)
      else kept.push(room)
      continue
    }
    const seen = room.status === 'playing' ? lastSeen(room) : null
    const expired =
      room.status === 'lobby'
        ? now - room.updatedAt >= LOBBY_IDLE_MS
        : seen !== null && now - seen >= PLAYING_ABANDONED_MS
    if (expired) {
      const next = close(room, 'expired', now)
      kept.push(next)
      closed.push(next)
    } else kept.push(room)
  }
  return { rooms: kept, closed, removed }
}
