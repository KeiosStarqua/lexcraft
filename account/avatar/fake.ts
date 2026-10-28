import { renderAvatarPng, type AvatarLook, type HairStyle } from './render'
import type { AvatarStylizer, StylizeInput, StylizeOutput } from './stylizer'

/**
 * The dev-only provider (`AVATAR_PROVIDER=fake`, accepted only with
 * `LEXCRAFT_DEV=1`): returns a procedural cartoon avatar picked by a digest
 * of the selfie, so a local studio run works without a key or a network. The
 * selfie is hashed in memory and dropped; nothing is stored or logged.
 */

const BACKGROUNDS = ['#e8a33d', '#d98a3a', '#c9a35c']
const SKINS = ['#f1c9a5', '#e0a878', '#c68642', '#8d5524', '#f7d7b9']
const HAIRS = ['#2b1b12', '#5a3825', '#8a5a2b', '#c9a35c', '#3b3b3b']
const SHIRTS = ['#2f6b4f', '#b4552d', '#f3e5c8', '#1f4d3a', '#7c4a2d']
const STYLES: readonly HairStyle[] = ['short', 'long', 'bald', 'cap']

const pick = <T>(list: readonly T[], n: number): T => list[n % list.length] as T

export function lookFromDigest(digest: ArrayLike<number>): AvatarLook {
  return {
    background: pick(BACKGROUNDS, digest[0] ?? 0),
    skin: pick(SKINS, digest[1] ?? 0),
    hair: pick(HAIRS, digest[2] ?? 0),
    shirt: pick(SHIRTS, digest[3] ?? 0),
    hairStyle: pick(STYLES, digest[4] ?? 0),
  }
}

/** Output side of the fake image: the real provider returns about 1024 px; this is small and fast. */
export const FAKE_IMAGE_SIZE = 512

export interface FakeStylizerOptions {
  /** Artificial latency, so the studio's progress state is visible in a live run. */
  readonly delayMs?: number
}

export function createFakeStylizer(options: FakeStylizerOptions = {}): AvatarStylizer {
  return {
    name: 'fake',
    async stylize(input: StylizeInput, signal: AbortSignal): Promise<StylizeOutput> {
      const digest = new Bun.CryptoHasher('sha256').update(input.bytes).digest()
      if (options.delayMs && options.delayMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, options.delayMs)
          signal.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(new Error('aborted'))
          })
        })
      }
      return { bytes: renderAvatarPng(lookFromDigest(digest), FAKE_IMAGE_SIZE) }
    },
  }
}
