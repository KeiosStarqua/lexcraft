import { base64UrlToBytes, verifyTicket, type AvatarId, type TicketSigner } from '@/core'

/**
 * Verifies room tickets with the shared `ACCOUNT_TICKET_SECRET` (plan 3.2,
 * unit A4). HMAC-SHA256 through Web Crypto behind the core `TicketSigner` port;
 * `verify` uses `crypto.subtle.verify`, which compares in constant time. There
 * is no network call: the account service only has to be up when the ticket is
 * issued. A failure is `{ ok: false }` and carries no detail, so nothing about
 * a forged or expired ticket can leak to the caller or the logs.
 */

export interface VerifiedTicket {
  readonly ok: true
  /** Account user id. Server-side only: stored on the seat, never sent to a client. */
  readonly userId: string
  /** Avatar id of the profile when the ticket was issued, or `null`. */
  readonly avatar: AvatarId | null
}

export interface TicketVerifier {
  verify(ticket: string): Promise<VerifiedTicket | { readonly ok: false }>
}

function createHmacVerifier(secret: string): TicketSigner {
  const encoder = new TextEncoder()
  const key = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return {
    // The rooms server never issues tickets; only the account service signs.
    sign: () => Promise.reject(new Error('The rooms server does not sign tickets')),
    async verify(message, signature) {
      const bytes = base64UrlToBytes(signature)
      if (!bytes) return false
      return crypto.subtle.verify('HMAC', await key, new Uint8Array(bytes), encoder.encode(message))
    },
  }
}

export function createTicketVerifier(secret: string, now: () => number = Date.now): TicketVerifier {
  const signer = createHmacVerifier(secret)
  return {
    async verify(ticket) {
      const result = await verifyTicket(ticket, signer, now)
      return result.ok ? { ok: true, userId: result.value.uid, avatar: result.value.avatar } : { ok: false }
    },
  }
}
