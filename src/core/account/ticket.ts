import { asciiToBytes, base64UrlToBytes, bytesToAscii, bytesToBase64Url } from './base64url'
import { isAvatarId, type AvatarId } from './avatar'
import {
  MAX_TICKET_LENGTH,
  MAX_TICKET_PAYLOAD_LENGTH,
  MAX_TICKET_SIGNATURE_LENGTH,
  TICKET_SKEW_SEC,
  TICKET_TTL_SEC,
  TICKET_VERSION,
  USER_ID_PATTERN,
} from './constants'
import { errResult, okResult, type Result } from '../schema/result'

/**
 * Room ticket (plan 3.2): `v1.<base64url(payload)>.<signature>`, signed over
 * `v1.<base64url(payload)>`. The account service issues it; the rooms server
 * verifies it with the same secret and no network call. Cryptography sits
 * behind the `TicketSigner` port (HMAC-SHA256 through Web Crypto in each
 * service), time behind `TicketClock`, so core stays pure and testable.
 *
 * Verification never throws: every failure is `{ ok: false, error }`.
 */

export interface TicketPayload {
  /** Account user id. Server-side only; never sent to other seats. */
  readonly uid: string
  /** Avatar id of the profile, or `null`. */
  readonly avatar: AvatarId | null
  /** Expiry, epoch seconds. The ticket is valid while `now < exp`. */
  readonly exp: number
}

/** Port: a keyed signature over text. Implementations must verify in constant time. */
export interface TicketSigner {
  /** Unpadded base64url signature of `message`. */
  sign(message: string): Promise<string>
  /** Constant-time check of a base64url `signature` over `message`. */
  verify(message: string, signature: string): Promise<boolean>
}

/** Port: current time in epoch milliseconds. */
export type TicketClock = () => number

const nowSeconds = (clock: TicketClock): number => Math.floor(clock() / 1000)

/** The payload of a ticket issued at `now` (epoch ms) that lives `TICKET_TTL_SEC`. */
export function createTicketPayload(uid: string, avatar: AvatarId | null, now: number): TicketPayload {
  return { uid, avatar, exp: Math.floor(now / 1000) + TICKET_TTL_SEC }
}

/** Expiry of a payload in epoch ms, for `AccountApi` responses. */
export const ticketExpiresAtMs = (payload: TicketPayload): number => payload.exp * 1000

function checkPayload(payload: TicketPayload): string | null {
  if (!USER_ID_PATTERN.test(payload.uid)) return 'Ticket user id is invalid'
  if (payload.avatar !== null && !isAvatarId(payload.avatar)) return 'Ticket avatar id is invalid'
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= 0) return 'Ticket expiry is invalid'
  return null
}

/** Fixed key order, so the same payload always has the same ticket. */
function payloadJson(payload: TicketPayload): string {
  return JSON.stringify({ uid: payload.uid, avatar: payload.avatar, exp: payload.exp })
}

/** Signs `payload`. Fails only for an invalid payload or a failing signer. */
export async function encodeTicket(payload: TicketPayload, signer: TicketSigner): Promise<Result<string>> {
  const invalid = checkPayload(payload)
  if (invalid) return errResult(invalid)
  const body = asciiToBytes(payloadJson(payload))
  if (!body) return errResult('Ticket payload must be ASCII')
  const signingInput = `${TICKET_VERSION}.${bytesToBase64Url(body)}`
  try {
    const signature = await signer.sign(signingInput)
    return okResult(`${signingInput}.${signature}`)
  } catch {
    return errResult('Ticket could not be signed')
  }
}

interface ParsedTicket {
  readonly signingInput: string
  readonly signature: string
  readonly payload: TicketPayload
}

function parseTicket(ticket: unknown): Result<ParsedTicket> {
  if (typeof ticket !== 'string') return errResult('Ticket must be text')
  if (ticket.length === 0 || ticket.length > MAX_TICKET_LENGTH) return errResult('Ticket has a bad length')
  const parts = ticket.split('.')
  if (parts.length !== 3) return errResult('Ticket has the wrong shape')
  const [version, body, signature] = parts as [string, string, string]
  if (version !== TICKET_VERSION) return errResult('Ticket version is not supported')
  if (body.length === 0 || body.length > MAX_TICKET_PAYLOAD_LENGTH) return errResult('Ticket payload has a bad length')
  if (signature.length === 0 || signature.length > MAX_TICKET_SIGNATURE_LENGTH) {
    return errResult('Ticket signature has a bad length')
  }
  const bytes = base64UrlToBytes(body)
  const text = bytes && bytesToAscii(bytes)
  if (!text) return errResult('Ticket payload is not valid')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return errResult('Ticket payload is not valid')
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return errResult('Ticket payload is not valid')
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort().join(',')
  if (keys !== 'avatar,exp,uid') return errResult('Ticket payload has unexpected fields')
  const { uid, avatar, exp } = record
  if (typeof uid !== 'string' || typeof exp !== 'number' || (avatar !== null && typeof avatar !== 'string')) {
    return errResult('Ticket payload is not valid')
  }
  const payload: TicketPayload = { uid, avatar: avatar as AvatarId | null, exp }
  const invalid = checkPayload(payload)
  if (invalid) return errResult(invalid)
  return okResult({ signingInput: `${version}.${body}`, signature, payload })
}

/**
 * Reads the payload of a ticket without checking the signature or the expiry.
 * For tests and diagnostics only: never trust the result for access.
 */
export function decodeTicket(ticket: string): Result<TicketPayload> {
  const parsed = parseTicket(ticket)
  return parsed.ok ? okResult(parsed.value.payload) : parsed
}

/**
 * The only check that grants identity: shape, version, signature, then expiry
 * against the injected clock. A ticket whose expiry lies further ahead than
 * `TICKET_TTL_SEC` (plus skew) is refused too, so a bug cannot mint a long-lived one.
 */
export async function verifyTicket(
  ticket: unknown,
  signer: TicketSigner,
  clock: TicketClock,
): Promise<Result<TicketPayload>> {
  const parsed = parseTicket(ticket)
  if (!parsed.ok) return parsed
  let signed = false
  try {
    signed = await signer.verify(parsed.value.signingInput, parsed.value.signature)
  } catch {
    return errResult('Ticket could not be verified')
  }
  if (!signed) return errResult('Ticket signature does not match')
  const now = nowSeconds(clock)
  const { exp } = parsed.value.payload
  if (now >= exp) return errResult('Ticket has expired')
  if (exp > now + TICKET_TTL_SEC + TICKET_SKEW_SEC) return errResult('Ticket lifetime is too long')
  return okResult(parsed.value.payload)
}
