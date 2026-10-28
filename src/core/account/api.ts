import type { AvatarDeleteKey, AvatarId, AvatarUploadMime } from './avatar'
import type { ChallengeMode } from './challenge'
import type { MatchReason, MatchRecordInput, MatchResult } from './match-record'
import type { Profile, ProfileUpdate } from './profile'

/**
 * The account service HTTP route table as types (plan 3.1, 3.3, 4). Types
 * only: `account/` implements it, the client and the rooms server import it,
 * so the three cannot drift. Better Auth's own routes (`/api/auth/*`:
 * sign-in, callback, sign-out, session) are not listed; they follow the
 * pinned Better Auth version.
 *
 * Conventions: JSON bodies unless noted, same-origin session cookie for
 * `session` routes, `Authorization: Bearer ACCOUNT_INTERNAL_TOKEN` for
 * `internal` routes, which Caddy also answers `404`. Every failure is an
 * `AccountErrorBody`.
 */

export type AccountAuth = 'none' | 'session' | 'internal' | 'session-or-delete-key'

export type AccountErrorCode =
  | 'bad-request'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'payload-too-large'
  | 'unsupported-media-type'
  | 'quota-exceeded'
  | 'unavailable'
  | 'consent-required'
  | 'internal'

export interface AccountErrorBody {
  readonly error: { readonly code: AccountErrorCode; readonly message: string }
}

// ------------------------------------------------------------ route bodies

export interface AccountConfig {
  /** Google sign-in is configured; the UI hides sign-in when `false`. */
  readonly google: boolean
  /** Avatar generation is on (provider configured and not `off`). */
  readonly avatarGeneration: boolean
}

export interface TicketResponse {
  readonly ticket: string
  /** Epoch ms when the ticket stops being valid. */
  readonly expiresAt: number
}

export interface MatchHistoryPlayer {
  readonly nickname: string
  readonly result: MatchResult
  readonly score: number
  /** `true` for the signed-in user's own seat. */
  readonly me: boolean
}

export interface MatchHistoryEntry {
  readonly id: string
  readonly venue: string
  readonly table: string | null
  readonly finishedAt: number
  readonly reason: MatchReason
  readonly rewardMode: ChallengeMode
  readonly rewardText: string | null
  readonly players: readonly MatchHistoryPlayer[]
}

export interface MatchHistoryPage {
  readonly matches: readonly MatchHistoryEntry[]
  /** Pass as `before` for the next page, or `null` at the end. */
  readonly nextBefore: number | null
}

export type AvatarJobStatus = 'pending' | 'ready' | 'failed'

export interface AvatarJob {
  readonly status: AvatarJobStatus
  /** Set when `ready`. */
  readonly avatarId: AvatarId | null
  /** Plain-language reason when `failed`. */
  readonly message: string | null
  readonly quota: 'ok' | 'user' | 'guest' | 'global'
}

export interface AvatarUploadResponse {
  readonly jobId: string
  /** Only for a guest upload: keep it to delete or attach the avatar. */
  readonly deleteKey: AvatarDeleteKey | null
}

export interface AttachAvatarBody {
  readonly avatarId: AvatarId
  /** Required for a guest avatar; the session proves ownership of a signed-in one. */
  readonly deleteKey?: AvatarDeleteKey
}

export interface DevSessionBody {
  readonly name: string
}

// ------------------------------------------------------------- route table

export interface AccountRouteSpec {
  readonly auth: AccountAuth
  /** Request body or query, `undefined` for none. */
  readonly request: unknown
  readonly response: unknown
}

/** `"<METHOD> <path>"` to its contract. `:id` and `:jobId` are path parameters. */
export interface AccountApi {
  'GET /api/account/healthz': { auth: 'none'; request: undefined; response: 'ok' }
  'GET /api/account/config': { auth: 'none'; request: undefined; response: AccountConfig }
  'GET /api/account/profile': { auth: 'session'; request: undefined; response: Profile }
  'PUT /api/account/profile': { auth: 'session'; request: ProfileUpdate; response: Profile }
  'PUT /api/account/profile/avatar': {
    auth: 'session'
    request: AttachAvatarBody | { avatarId: null }
    response: Profile
  }
  'POST /api/account/ticket': { auth: 'session'; request: undefined; response: TicketResponse }
  'DELETE /api/account/me': { auth: 'session'; request: undefined; response: { deleted: true } }
  'GET /api/account/matches': {
    auth: 'session'
    /** Query: `before` (epoch ms, optional), `limit` (1..50, default 50). */
    request: { before?: number; limit?: number }
    response: MatchHistoryPage
  }
  'POST /api/account/internal/matches': {
    auth: 'internal'
    request: MatchRecordInput
    /** `created` the first time, `duplicate` for a retry of the same `roomKey`. */
    response: { status: 'created' | 'duplicate' }
  }
  /** Body: raw image bytes of an `AvatarUploadMime`; header `X-Selfie-Consent: v1` required. */
  'POST /api/account/avatar': {
    auth: 'none'
    request: { contentType: AvatarUploadMime; consent: string; bytes: Uint8Array }
    response: AvatarUploadResponse
  }
  'GET /api/account/avatar/jobs/:jobId': { auth: 'none'; request: undefined; response: AvatarJob }
  /** Image bytes (`image/webp`), immutable cache. */
  'GET /api/account/avatar/:id.webp': { auth: 'none'; request: undefined; response: Uint8Array }
  'DELETE /api/account/avatar/:id': {
    auth: 'session-or-delete-key'
    request: { deleteKey?: AvatarDeleteKey }
    response: { deleted: true }
  }
  /** Registered only when the process runs with `LEXCRAFT_DEV=1` on a loopback URL. */
  'POST /api/account/dev/session': { auth: 'none'; request: DevSessionBody; response: Profile }
}

export type AccountRoute = keyof AccountApi
export type AccountRequest<R extends AccountRoute> = AccountApi[R]['request']
export type AccountResponse<R extends AccountRoute> = AccountApi[R]['response']

/** Compile-time check that every entry is a well-formed spec. */
export type AccountApiIsValid = AccountApi extends Record<string, AccountRouteSpec> ? true : never

/** Routes that need the internal bearer token. */
export const INTERNAL_ROUTES = ['POST /api/account/internal/matches'] as const satisfies readonly AccountRoute[]
