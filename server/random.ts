import type { Random } from '@/core'

/**
 * `Random` backed by the platform CSPRNG (`crypto.getRandomValues`). Room
 * codes, ids and seat tokens (which prove seat ownership) must come from this,
 * never from `Math.random`. 53 random bits per call, like a double mantissa.
 */
export function createCsprngRandom(): Random {
  const words = new Uint32Array(2)
  return () => {
    crypto.getRandomValues(words)
    const high = (words[0] as number) >>> 5 // 27 bits
    const low = (words[1] as number) >>> 6 // 26 bits
    return (high * 67_108_864 + low) / 9_007_199_254_740_992
  }
}
