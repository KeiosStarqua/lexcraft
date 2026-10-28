import type { AvatarId } from '../account/avatar'
import type { ActionErrorCode, GameState, Placement } from '../game'
import type { Letter } from '../tiles'

/**
 * Temporary demo rooms (plan R1, `DESIGN.md` "Temporary demo rooms"). Pure data
 * model; no sockets, no UI. The rooms use the unchanged Lexcraft rules.
 */

export type RoomStatus = 'lobby' | 'playing' | 'finished' | 'closed'

/** Why a room is `closed` (room administration, not a Lexcraft rule). */
export type RoomClosedReason = 'host-left' | 'abandoned' | 'expired'

/** Only pack today; a string so the multi-mode `PackId` can replace it. */
export type RoomPack = 'lexcraft'

/** Server-side seat. `token` is secret and never appears in a `RoomView`. */
export interface RoomPlayer {
  /** 0..maxPlayers-1; equals the engine player index. */
  readonly seat: number
  /** 1..16 chars, trimmed, NFC, no control chars, unique within the room. */
  readonly nickname: string
  readonly token: string
  /**
   * Account user id of a ticketed seat (plan 3.2), `null` for a guest. Internal:
   * it never appears in a `RoomView`, a listing or a log.
   */
  readonly userId: string | null
  /** Avatar id shown to the table: the ticket's for a signed-in seat, the guest's own pass-through otherwise. */
  readonly avatar: AvatarId | null
  readonly connected: boolean
  /** Epoch ms of the last drop; `null` while connected. Drives Q3 and expiry. */
  readonly disconnectedAt: number | null
  /** Epoch ms. */
  readonly joinedAt: number
}

export interface RoomConfig {
  /** 2..4, default 2. */
  readonly maxPlayers: number
  /** Demo languages (`en` | `vi`); the first is the room's lead language. */
  readonly languages: readonly string[]
  /** Core board share payload; absent = default 15x15 board. */
  readonly boardPayload?: string
}

export interface Room {
  /** Random id, server-side. */
  readonly id: string
  /** 4 chars from `ROOM_CODE_ALPHABET`, unique among stored rooms. */
  readonly code: string
  /** `DEFAULT_VENUE` when there is no venue param. */
  readonly venue: string
  readonly table: string | null
  /** Seat of the host (always 0 in v0). */
  readonly host: number
  readonly players: readonly RoomPlayer[]
  readonly status: RoomStatus
  readonly pack: RoomPack
  readonly config: RoomConfig
  /** Engine state, server-side only (holds every rack and the bag). */
  readonly game: GameState | null
  /** Plain-language summary of the last move, e.g. "Ann played CAT for 6." */
  readonly lastMove: string | null
  /** Set while `status` is `closed`. */
  readonly closedReason: RoomClosedReason | null
  /** +1 on every change; carried in every snapshot. */
  readonly version: number
  readonly createdAt: number
  readonly updatedAt: number
  /** Epoch ms when the room became `finished` or `closed`; `null` before. */
  readonly endedAt: number | null
}

/** Error codes that cross the wire (plan 4.2) plus the engine's own codes. */
export type RoomErrorCode =
  | 'room-not-found'
  | 'room-full'
  | 'not-host'
  | 'not-your-turn'
  | 'bad-state'
  | 'stale'
  | 'invalid-message'
  | 'server-busy'
  /** The join carried a ticket that is expired, forged or malformed (plan 3.2). The socket stays open; resend `join` without it to play as a guest. */
  | 'ticket-invalid'
  | ActionErrorCode

export interface RoomError {
  readonly code: RoomErrorCode
  /** Plain language, shown to the player. */
  readonly message: string
  /** Rejected words, for `invalid-word`. */
  readonly words?: readonly string[]
}

export type RoomResult<Extra extends object = object> =
  | ({ readonly ok: true; readonly room: Room } & Extra)
  | { readonly ok: false; readonly error: RoomError }

// ---------------------------------------------------------------- moves

export interface PlaceMove {
  readonly type: 'place'
  readonly placements: readonly Placement[]
  /** The `version` the client saw. */
  readonly base: number
}

export interface ExchangeMove {
  readonly type: 'exchange'
  readonly letters: readonly Letter[]
  readonly base: number
}

export interface PassMove {
  readonly type: 'pass'
  readonly base: number
}

export type RoomMove = PlaceMove | ExchangeMove | PassMove

// ---------------------------------------------------------------- engine port

export type MoveSummary =
  | { readonly kind: 'place'; readonly words: readonly string[]; readonly score: number }
  | { readonly kind: 'exchange'; readonly count: number }
  | { readonly kind: 'pass' }

export interface RoomEngineStartInput {
  readonly config: RoomConfig
  /** Nicknames in seat order; index = engine player index. */
  readonly playerNames: readonly string[]
}

export type RoomEngineStartResult =
  | { readonly ok: true; readonly game: GameState }
  | { readonly ok: false; readonly error: RoomError }

export type RoomEngineMoveResult =
  | { readonly ok: true; readonly game: GameState; readonly summary: MoveSummary }
  | { readonly ok: false; readonly error: RoomError }

/**
 * The single seam to the rules (plan section 7). Core stays testable with a
 * stub; the real adapter (`createGame` / `placeMove` / `exchangeTiles` /
 * `passTurn` plus dictionary loading) is the server's `room-engine.ts` (R2).
 * Implementations never throw for illegal moves.
 */
export interface RoomEngine {
  start(input: RoomEngineStartInput): RoomEngineStartResult
  place(game: GameState, placements: readonly Placement[]): RoomEngineMoveResult
  exchange(game: GameState, letters: readonly Letter[]): RoomEngineMoveResult
  pass(game: GameState): RoomEngineMoveResult
}

// ---------------------------------------------------------------- views

/** One JSON snapshot per seat. Never carries other seats' racks, the bag or tokens. */
export interface RoomView {
  readonly v: 1
  readonly code: string
  readonly venue: string
  readonly table: string | null
  readonly status: RoomStatus
  readonly closedReason: RoomClosedReason | null
  readonly version: number
  readonly mySeat: number
  readonly host: number
  readonly config: RoomConfig
  readonly players: readonly {
    readonly seat: number
    readonly nickname: string
    /** Public avatar id, or `null` (initials). Never the account user id. */
    readonly avatar: AvatarId | null
    readonly connected: boolean
    /** Epoch ms of the drop; lets the UI offer "End game" after 5 minutes (Q3). */
    readonly disconnectedAt: number | null
    /** `null` in the lobby. */
    readonly score: number | null
  }[]
  /** Only while playing / finished. */
  readonly game: null | {
    /** Board letters, row-major. */
    readonly letters: readonly (string | null)[]
    readonly currentPlayerIndex: number
    readonly passStreak: number
    /** A number, not the letters. */
    readonly bagCount: number
    /** Sizes only. */
    readonly rackCounts: readonly number[]
    readonly winners: readonly number[]
    readonly lastMove: string | null
  }
  /** The viewer's own rack; empty in the lobby. */
  readonly myRack: readonly string[]
}

/** One row of the per-venue open-room list (`GET /api/rooms?venue=`). */
export interface RoomListing {
  readonly code: string
  /** Host nickname. */
  readonly host: string
  readonly table: string | null
  /** Seats taken. */
  readonly seats: number
  readonly maxPlayers: number
  readonly languages: readonly string[]
  readonly createdAt: number
}
