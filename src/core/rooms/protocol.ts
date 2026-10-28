import { isAvatarId, type AvatarId } from '../account/avatar'
import { MAX_TICKET_LENGTH } from '../account/constants'
import { isChallengeMode } from '../account/challenge'
import { MAX_BOARD_SIZE } from '../board'
import { RACK_SIZE } from '../tiles'
import { MAX_FRAME_BYTES } from './constants'
import type { ChallengeInput } from './challenge'
import type { ExchangeMove, PassMove, PlaceMove, RoomError, RoomErrorCode, RoomView } from './types'

/**
 * Wire protocol v1 (plan 4.2): one JSON text frame per message. Validation is
 * hand-written (core has no zod). Parsing never throws; unknown fields are
 * dropped.
 */

// ---------------------------------------------------------------- client -> server

export interface JoinMessage {
  readonly type: 'join'
  readonly nickname: string
  readonly token?: string
  /**
   * Signed-in only (plan 3.2): a 60 s room ticket from `POST /api/account/ticket`.
   * Used for a new seat, ignored on a rejoin by `token`. Never echoed back.
   */
  readonly ticket?: string
  /** Guest pass-through: the avatar id of a guest's own selfie. Ignored when a valid ticket is present. */
  readonly avatarId?: AvatarId
}
export interface StartMessage {
  readonly type: 'start'
}
export interface LeaveMessage {
  readonly type: 'leave'
}
/** Q3: end an abandoned game (a player was disconnected for 5 minutes). */
export interface EndMessage {
  readonly type: 'end'
}
/**
 * Host only, lobby only (plan 4.2): replaces the Friendly / Friendly Bet
 * proposal and clears every agreement. The description is raw text; the server
 * cleans it and answers `challenge-invalid` when it cannot be used.
 */
export interface ChallengeMessage {
  readonly type: 'challenge'
  readonly challenge: ChallengeInput
}
/** A joiner accepts the Friendly Bet proposal. `ageAffirmed` must be `true` (Q11). */
export interface AgreeMessage {
  readonly type: 'agree'
  readonly ageAffirmed: true
}
export interface PingMessage {
  readonly type: 'ping'
}

export type ClientMessage =
  | JoinMessage
  | StartMessage
  | PlaceMove
  | ExchangeMove
  | PassMove
  | LeaveMessage
  | EndMessage
  | ChallengeMessage
  | AgreeMessage
  | PingMessage

// ---------------------------------------------------------------- server -> client

export type ServerMessage =
  | { readonly type: 'joined'; readonly token: string; readonly view: RoomView }
  | { readonly type: 'view'; readonly view: RoomView }
  | {
      readonly type: 'error'
      readonly code: RoomErrorCode
      readonly message: string
      readonly words?: readonly string[]
    }
  | { readonly type: 'pong' }

export type ParseResult =
  | { readonly ok: true; readonly message: ClientMessage }
  | { readonly ok: false; readonly error: RoomError }

const bad = (message: string): ParseResult => ({
  ok: false,
  error: { code: 'invalid-message', message },
})

/** UTF-8 byte length without relying on a platform encoder. */
export function utf8ByteLength(text: string): number {
  let bytes = 0
  for (const char of text) {
    const code = char.codePointAt(0) as number
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  return bytes
}

const MAX_RAW_NICKNAME = 64
const TOKEN_FORMAT = /^[A-Za-z0-9]{1,64}$/
/** Raw description length before sanitising; the cleaned text is capped at 80 characters. */
const MAX_RAW_DESCRIPTION = 400
const MAX_LETTER_LENGTH = 4
const MAX_PLACEMENTS = MAX_BOARD_SIZE

type Obj = Record<string, unknown>

const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isBase = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isLetter = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 1 && value.length <= MAX_LETTER_LENGTH

const isCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_BOARD_SIZE

/** Parses one text frame from a client. Never throws. */
export function parseClientMessage(frame: unknown): ParseResult {
  if (typeof frame !== 'string') return bad('Messages must be text')
  if (utf8ByteLength(frame) > MAX_FRAME_BYTES) return bad('Message is too large')
  let value: unknown
  try {
    value = JSON.parse(frame)
  } catch {
    return bad('Message is not valid JSON')
  }
  if (!isObject(value)) return bad('Message must be a JSON object')

  switch (value.type) {
    case 'join': {
      const { nickname, token, ticket, avatarId } = value
      if (typeof nickname !== 'string' || nickname.length > MAX_RAW_NICKNAME) {
        return bad('Nickname is missing or too long')
      }
      if (token !== undefined && (typeof token !== 'string' || !TOKEN_FORMAT.test(token))) {
        return bad('Token is not valid')
      }
      // A malformed ticket is not a protocol error: the server answers `ticket-invalid`.
      // Only the type and size are checked here, so a huge value never reaches the verifier.
      if (ticket !== undefined && (typeof ticket !== 'string' || ticket.length === 0 || ticket.length > MAX_TICKET_LENGTH)) {
        return bad('Ticket is not valid')
      }
      return {
        ok: true,
        message: {
          type: 'join',
          nickname,
          ...(token === undefined ? {} : { token }),
          ...(ticket === undefined ? {} : { ticket }),
          // A bad avatar id is dropped, never fatal: a stale value must not stop a guest from sitting down.
          ...(isAvatarId(avatarId) ? { avatarId } : {}),
        },
      }
    }
    case 'challenge': {
      const { challenge } = value
      if (!isObject(challenge)) return bad('Challenge is missing')
      if (!isChallengeMode(challenge.mode)) return bad('Challenge mode is not supported')
      const { description } = challenge
      if (description !== undefined && (typeof description !== 'string' || description.length > MAX_RAW_DESCRIPTION)) {
        return bad('Agreement text is not valid')
      }
      return {
        ok: true,
        message: {
          type: 'challenge',
          challenge: { mode: challenge.mode, ...(description === undefined ? {} : { description }) },
        },
      }
    }
    case 'agree':
      if (value.ageAffirmed !== true) {
        return { ok: false, error: { code: 'challenge-invalid', message: 'Confirm you are 18 or older to agree' } }
      }
      return { ok: true, message: { type: 'agree', ageAffirmed: true } }
    case 'start':
    case 'leave':
    case 'end':
    case 'ping':
      return { ok: true, message: { type: value.type } }
    case 'pass':
      if (!isBase(value.base)) return bad('Base version is missing')
      return { ok: true, message: { type: 'pass', base: value.base } }
    case 'exchange': {
      const { letters, base } = value
      if (!isBase(base)) return bad('Base version is missing')
      if (!Array.isArray(letters) || letters.length < 1 || letters.length > RACK_SIZE) {
        return bad('Choose 1 to 7 letters to exchange')
      }
      if (!letters.every(isLetter)) return bad('Letters are not valid')
      return { ok: true, message: { type: 'exchange', letters: [...letters] as string[], base } }
    }
    case 'place': {
      const { placements, base } = value
      if (!isBase(base)) return bad('Base version is missing')
      if (!Array.isArray(placements) || placements.length < 1 || placements.length > MAX_PLACEMENTS) {
        return bad('Place at least one letter')
      }
      const parsed: { x: number; y: number; letter: string }[] = []
      for (const item of placements) {
        if (!isObject(item) || !isCoordinate(item.x) || !isCoordinate(item.y) || !isLetter(item.letter)) {
          return bad('Placements are not valid')
        }
        parsed.push({ x: item.x, y: item.y, letter: item.letter })
      }
      return { ok: true, message: { type: 'place', placements: parsed, base } }
    }
    default:
      return bad('Unknown message')
  }
}

/** Serializes any wire message to its JSON text frame. */
export function serialize(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message)
}

/** `error` frame for a command failure (the engine's `words` ride along). */
export function errorMessage(error: RoomError): ServerMessage {
  return error.words
    ? { type: 'error', code: error.code, message: error.message, words: error.words }
    : { type: 'error', code: error.code, message: error.message }
}
