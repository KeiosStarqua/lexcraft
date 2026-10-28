import type { AvatarStoredMime, AvatarUploadMime } from '@/core'

/**
 * The avatar image pipeline (research section 6). Two jobs:
 *
 * - `sniffImage`: magic-byte check of an UPLOADED selfie. The selfie is never
 *   decoded by this service; it is forwarded to the provider as is.
 * - `finalizeAvatar`: turns the PROVIDER's image into the stored avatar with
 *   `Bun.Image` (no dependency): decode check, square check, 256 px, WebP,
 *   hard cap 64 KB. The provider image is never stored.
 */

export const AVATAR_SIZE = 256
/** Stored avatars never exceed this (research section 6). */
export const MAX_AVATAR_BYTES = 64 * 1024
/** Largest provider image accepted before decoding. */
export const MAX_PROVIDER_IMAGE_BYTES = 4 * 1024 * 1024
/** Provider image side, in pixels (research: width and height each 512 to 2048; 256 admits the small fake). */
export const MIN_PROVIDER_SIDE = 256
export const MAX_PROVIDER_SIDE = 2048
const WEBP_QUALITY = 80
const WEBP_QUALITY_RETRY = 60

const startsWith = (bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean =>
  bytes.length >= offset + prefix.length && prefix.every((value, i) => bytes[offset + i] === value)

/** The image type the bytes really are (by magic number), or `null`. */
export function sniffImage(bytes: Uint8Array): AvatarUploadMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  // RIFF....WEBP
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

export class AvatarImageError extends Error {
  constructor(readonly detail: 'type' | 'size' | 'shape' | 'decode' | 'too-big') {
    super(`avatar image ${detail}`)
    this.name = 'AvatarImageError'
  }
}

export interface FinalAvatar {
  readonly bytes: Uint8Array
  readonly mime: AvatarStoredMime
}

/** Throws `AvatarImageError` for anything that is not a usable provider image. Error messages carry no image data. */
export async function finalizeAvatar(source: Uint8Array): Promise<FinalAvatar> {
  if (source.length === 0 || source.length > MAX_PROVIDER_IMAGE_BYTES) throw new AvatarImageError('size')
  if (sniffImage(source) === null) throw new AvatarImageError('type')
  try {
    const meta = await new Bun.Image(source).metadata()
    const { width, height } = meta
    if (width < MIN_PROVIDER_SIDE || height < MIN_PROVIDER_SIDE || width > MAX_PROVIDER_SIDE || height > MAX_PROVIDER_SIDE) {
      throw new AvatarImageError('shape')
    }
    // Square-ish only: the resize below must not distort a face.
    if (Math.abs(width - height) > Math.max(width, height) * 0.02) throw new AvatarImageError('shape')

    for (const quality of [WEBP_QUALITY, WEBP_QUALITY_RETRY]) {
      const out = await new Bun.Image(source).resize(AVATAR_SIZE, AVATAR_SIZE).webp({ quality }).bytes()
      if (out.length > MAX_AVATAR_BYTES) continue
      const check = await new Bun.Image(out).metadata()
      if (check.format !== 'webp' || check.width !== AVATAR_SIZE || check.height !== AVATAR_SIZE) throw new AvatarImageError('decode')
      return { bytes: out, mime: 'image/webp' }
    }
    throw new AvatarImageError('too-big')
  } catch (error) {
    if (error instanceof AvatarImageError) throw error
    throw new AvatarImageError('decode')
  }
}

/** 256 px WebP of a locally rendered PNG (stock avatars, tests). Same encoder settings as `finalizeAvatar`. */
export async function encodeStoredWebp(png: Uint8Array): Promise<Uint8Array> {
  return new Bun.Image(png).resize(AVATAR_SIZE, AVATAR_SIZE).webp({ quality: WEBP_QUALITY }).bytes()
}
