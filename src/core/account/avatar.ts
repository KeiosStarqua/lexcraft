import { base64UrlToBytes, bytesToBase64Url } from './base64url'
import {
  AVATAR_ID_BYTES,
  AVATAR_ID_LENGTH,
  AVATAR_STORED_MIMES,
  AVATAR_UPLOAD_MIMES,
} from './constants'

/**
 * Avatar identifiers and the image type allow-lists (plan 4.3). An avatar id
 * is an unguessable 128-bit capability, not a secret: anyone in a room sees it.
 */

export type AvatarId = string & { readonly __brand: 'AvatarId' }
/** Proof of ownership of a guest avatar. Same shape as an id; keep it secret. */
export type AvatarDeleteKey = string & { readonly __brand: 'AvatarDeleteKey' }

const PATTERN = new RegExp(`^[A-Za-z0-9_-]{${AVATAR_ID_LENGTH}}$`)

function isIdText(value: unknown): value is string {
  if (typeof value !== 'string' || !PATTERN.test(value)) return false
  // Canonical spelling only: 22 characters carry 16 bytes plus 4 zero bits.
  const bytes = base64UrlToBytes(value)
  return bytes !== null && bytes.length === AVATAR_ID_BYTES
}

export function isAvatarId(value: unknown): value is AvatarId {
  return isIdText(value)
}

export function isAvatarDeleteKey(value: unknown): value is AvatarDeleteKey {
  return isIdText(value)
}

/** Builds an id from 16 bytes drawn from a CSPRNG by the caller. */
export function createAvatarId(bytes: Uint8Array): AvatarId {
  if (bytes.length !== AVATAR_ID_BYTES) throw new RangeError(`An avatar id needs ${AVATAR_ID_BYTES} bytes`)
  return bytesToBase64Url(bytes) as AvatarId
}

/** Same encoding for the guest delete key. */
export function createAvatarDeleteKey(bytes: Uint8Array): AvatarDeleteKey {
  return createAvatarId(bytes) as string as AvatarDeleteKey
}

export type AvatarUploadMime = (typeof AVATAR_UPLOAD_MIMES)[number]
export type AvatarStoredMime = (typeof AVATAR_STORED_MIMES)[number]

/** Lower-cases and drops parameters (`image/PNG; x=y` is `image/png`). */
function baseMime(value: string): string {
  return (value.split(';')[0] ?? '').trim().toLowerCase()
}

export function parseAvatarUploadMime(value: string | null | undefined): AvatarUploadMime | null {
  const mime = baseMime(value ?? '')
  return (AVATAR_UPLOAD_MIMES as readonly string[]).includes(mime) ? (mime as AvatarUploadMime) : null
}

export function isAvatarStoredMime(value: unknown): value is AvatarStoredMime {
  return typeof value === 'string' && (AVATAR_STORED_MIMES as readonly string[]).includes(value)
}

/** Public path of a ready avatar (immutable cache). */
export function avatarPath(id: AvatarId): string {
  return `/api/account/avatar/${id}.webp`
}
