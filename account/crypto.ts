import { base64UrlToBytes, bytesToBase64Url, type TicketSigner } from '@/core'

/**
 * HMAC-SHA256 adapter for the core `TicketSigner` port (plan 3.1: HMAC lives
 * in each service, never in core). `verify` uses `crypto.subtle.verify`,
 * which compares in constant time.
 */
export async function createHmacSigner(secret: string): Promise<TicketSigner> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
  return {
    async sign(message) {
      const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
      return bytesToBase64Url(new Uint8Array(signature))
    },
    async verify(message, signature) {
      const bytes = base64UrlToBytes(signature)
      if (!bytes) return false
      return crypto.subtle.verify('HMAC', key, new Uint8Array(bytes), new TextEncoder().encode(message))
    },
  }
}

/** Constant-time string comparison for bearer tokens (equal-length digests, then a bytewise OR). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  const x = new Uint8Array(da)
  const y = new Uint8Array(db)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= (x[i] as number) ^ (y[i] as number)
  return diff === 0
}
