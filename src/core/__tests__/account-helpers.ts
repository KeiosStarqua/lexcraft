import { createHmac, timingSafeEqual } from 'node:crypto'
import type { TicketSigner } from '@/core'

/** Test-only HMAC-SHA256 signer (the services use Web Crypto behind the same port). */
export function hmacSigner(secret: string): TicketSigner {
  const sign = (message: string): string => createHmac('sha256', secret).update(message).digest('base64url')
  return {
    sign: async (message) => sign(message),
    verify: async (message, signature) => {
      const expected = Buffer.from(sign(message))
      const given = Buffer.from(signature)
      return expected.length === given.length && timingSafeEqual(expected, given)
    },
  }
}

export const SECRET = 'test-ticket-secret-0123456789abcdef'
export const NOW_MS = 1_700_000_000_000
/** A canonical avatar id: 16 bytes 0x00..0x0f. */
export const AVATAR = 'AAECAwQFBgcICQoLDA0ODw'
