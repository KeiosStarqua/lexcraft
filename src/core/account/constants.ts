/**
 * Account contracts: limits and formats (plan `docs/plans/2026-10-28-beer-house-phase1.md`,
 * unit A0; `DESIGN.md` "Accounts and profiles"). Frozen after A0.
 */

// ---------------------------------------------------------------- tickets

/** Version tag of the room ticket, the first dot-separated part. */
export const TICKET_VERSION = 'v1'
/** A ticket is valid for this long after it is issued (plan 3.2). */
export const TICKET_TTL_SEC = 60
/** Tolerated clock difference between the issuing and the verifying process. */
export const TICKET_SKEW_SEC = 5
/** Longest ticket text accepted before any parsing. */
export const MAX_TICKET_LENGTH = 512
/** Longest base64url payload part accepted. */
export const MAX_TICKET_PAYLOAD_LENGTH = 256
/** Longest base64url signature part accepted (HMAC-SHA256 is 43). */
export const MAX_TICKET_SIGNATURE_LENGTH = 128

/** Account user id as issued by Better Auth: opaque, URL-safe, 1..64 characters. */
export const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

// ------------------------------------------------------------- challenges

/** `friendly` records no reward; `friendly-bet` records a free-text social agreement (plan 4.2). */
export const CHALLENGE_MODES = ['friendly', 'friendly-bet'] as const
export const DEFAULT_CHALLENGE_MODE = 'friendly'
/** Reward description length, in code points (plan 4.2). */
export const MAX_REWARD_DESCRIPTION_LENGTH = 80
/** Q9 (default): a Friendly Bet is exactly two seats. */
export const FRIENDLY_BET_SEATS = 2

// --------------------------------------------------------------- profiles

/** Nickname given to a new profile when Google supplies no usable name (plan 4.1). */
export const DEFAULT_PROFILE_NICKNAME = 'Khách'

// ---------------------------------------------------------------- avatars

/** Avatar id and guest delete key: 16 random bytes as unpadded base64url. */
export const AVATAR_ID_LENGTH = 22
export const AVATAR_ID_BYTES = 16
/** The one house style of Phase 1 (plan 4.3, Q7); a new look is a new version. */
export const AVATAR_STYLE = 'lexcraft-pub-v1'
/** Version of the selfie consent text the client shows and the server requires. */
export const AVATAR_CONSENT_VERSION = 'v1'
/** Image types a selfie upload may have (the browser re-encodes before upload). */
export const AVATAR_UPLOAD_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const
/** Image types a stored avatar may have (WebP; JPEG is the V0 fallback pipeline). */
export const AVATAR_STORED_MIMES = ['image/webp', 'image/jpeg'] as const

// ----------------------------------------------------------------- http

/** Everything under this prefix needs the bearer token and is `404` at the edge (plan 3.3). */
export const ACCOUNT_INTERNAL_PREFIX = '/api/account/internal/'
/** Cap on the match history page. */
export const MAX_HISTORY_PAGE = 50
