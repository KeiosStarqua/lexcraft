import { describe, expect, test } from 'bun:test'
import {
  bytesToBase64Url,
  base64UrlToBytes,
  createTicketPayload,
  decodeTicket,
  encodeTicket,
  MAX_TICKET_LENGTH,
  TICKET_TTL_SEC,
  verifyTicket,
  type AvatarId,
  type TicketPayload,
} from '@/core'
import { AVATAR, hmacSigner, NOW_MS, SECRET } from './account-helpers'

const signer = hmacSigner(SECRET)
const clock = (ms: number) => () => ms

const payload: TicketPayload = { uid: 'usr_Abc123', avatar: AVATAR as AvatarId, exp: NOW_MS / 1000 + TICKET_TTL_SEC }

async function issue(p: TicketPayload = payload): Promise<string> {
  const result = await encodeTicket(p, signer)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/** Swaps one base64url character for a different one. */
function flip(text: string, index: number): string {
  const char = text.charAt(index)
  return text.slice(0, index) + (char === 'A' ? 'B' : 'A') + text.slice(index + 1)
}

describe('base64url', () => {
  test('round-trips every length and rejects non-canonical text', () => {
    for (let n = 0; n < 12; n += 1) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255)
      const text = bytesToBase64Url(bytes)
      expect(base64UrlToBytes(text)).toEqual(bytes)
    }
    expect(base64UrlToBytes('AB=')).toBeNull()
    expect(base64UrlToBytes('A+B/')).toBeNull()
    expect(base64UrlToBytes('A')).toBeNull()
    // Same bytes, non-zero unused trailing bits.
    expect(base64UrlToBytes('AB')).toBeNull()
    expect(base64UrlToBytes('AA')).toEqual(new Uint8Array([0]))
  })
})

describe('ticket golden', () => {
  test('pins one ticket byte for byte', async () => {
    expect(await issue()).toBe(GOLDEN_TICKET)
  })

  test('the golden ticket verifies and decodes', async () => {
    const verified = await verifyTicket(GOLDEN_TICKET, signer, clock(NOW_MS))
    expect(verified).toEqual({ ok: true, value: payload })
    expect(decodeTicket(GOLDEN_TICKET)).toEqual({ ok: true, value: payload })
  })
})

describe('ticket round trip', () => {
  test('createTicketPayload expires after 60 seconds', () => {
    expect(createTicketPayload('u1', null, NOW_MS)).toEqual({ uid: 'u1', avatar: null, exp: NOW_MS / 1000 + 60 })
  })

  test('issue then verify, with and without an avatar', async () => {
    for (const avatar of [null, AVATAR as AvatarId]) {
      const p = createTicketPayload('user-1', avatar, NOW_MS)
      const ticket = await issue(p)
      expect(await verifyTicket(ticket, signer, clock(NOW_MS + 1000))).toEqual({ ok: true, value: p })
    }
  })

  test('valid up to the last second, expired at exp', async () => {
    const ticket = await issue(createTicketPayload('user-1', null, NOW_MS))
    expect((await verifyTicket(ticket, signer, clock(NOW_MS + 59_000))).ok).toBe(true)
    const late = await verifyTicket(ticket, signer, clock(NOW_MS + 60_000))
    expect(late).toEqual({ ok: false, error: 'Ticket has expired' })
  })

  test('refuses a ticket with a lifetime longer than the ttl', async () => {
    const ticket = await issue({ ...payload, exp: NOW_MS / 1000 + 3600 })
    const result = await verifyTicket(ticket, signer, clock(NOW_MS))
    expect(result).toEqual({ ok: false, error: 'Ticket lifetime is too long' })
  })

  test('encode refuses invalid payloads', async () => {
    expect((await encodeTicket({ ...payload, uid: '' }, signer)).ok).toBe(false)
    expect((await encodeTicket({ ...payload, uid: 'bad id' }, signer)).ok).toBe(false)
    expect((await encodeTicket({ ...payload, avatar: 'short' as AvatarId }, signer)).ok).toBe(false)
    expect((await encodeTicket({ ...payload, exp: 1.5 }, signer)).ok).toBe(false)
    expect((await encodeTicket({ ...payload, exp: 0 }, signer)).ok).toBe(false)
  })
})

describe('ticket tampering fails without throwing', () => {
  test('a changed byte anywhere', async () => {
    const ticket = await issue()
    const dots = [ticket.indexOf('.'), ticket.lastIndexOf('.')] as const
    for (let i = 0; i < ticket.length; i += 1) {
      if (dots.includes(i)) continue
      const result = await verifyTicket(flip(ticket, i), signer, clock(NOW_MS))
      expect(result.ok).toBe(false)
    }
  })

  test('wrong secret', async () => {
    const ticket = await issue()
    const result = await verifyTicket(ticket, hmacSigner('another-secret-another-secret-00'), clock(NOW_MS))
    expect(result).toEqual({ ok: false, error: 'Ticket signature does not match' })
  })

  test('wrong version, shape and length', async () => {
    const ticket = await issue()
    const [, body, sig] = ticket.split('.') as [string, string, string]
    for (const bad of [
      `v2.${body}.${sig}`,
      `${body}.${sig}`,
      `v1.${body}.${sig}.x`,
      `v1.${body}.`,
      `v1..${sig}`,
      '',
      '...',
      `v1.${'A'.repeat(MAX_TICKET_LENGTH)}.${sig}`,
      `v1.${body}.${'A'.repeat(200)}`,
    ]) {
      expect((await verifyTicket(bad, signer, clock(NOW_MS))).ok).toBe(false)
    }
    for (const notText of [null, undefined, 42, {}, ['v1.a.b']]) {
      expect((await verifyTicket(notText, signer, clock(NOW_MS))).ok).toBe(false)
    }
  })

  test('a correctly signed but malformed payload is refused', async () => {
    const forge = async (json: string) => {
      const body = bytesToBase64Url(Uint8Array.from(json, (c) => c.charCodeAt(0)))
      const signingInput = `v1.${body}`
      return `${signingInput}.${await signer.sign(signingInput)}`
    }
    const exp = NOW_MS / 1000 + 30
    for (const json of [
      'not json',
      '[]',
      'null',
      JSON.stringify({ uid: 'u1', avatar: null }),
      JSON.stringify({ uid: 'u1', avatar: null, exp, extra: 1 }),
      JSON.stringify({ uid: 7, avatar: null, exp }),
      JSON.stringify({ uid: 'u1', avatar: 'nope', exp }),
      JSON.stringify({ uid: 'u1', avatar: null, exp: String(exp) }),
      JSON.stringify({ uid: 'u 1', avatar: null, exp }),
    ]) {
      expect((await verifyTicket(await forge(json), signer, clock(NOW_MS))).ok).toBe(false)
    }
    // Control: the same forge path accepts a well-formed payload.
    const good = await forge(JSON.stringify({ uid: 'u1', avatar: null, exp }))
    expect((await verifyTicket(good, signer, clock(NOW_MS))).ok).toBe(true)
  })

  test('over-long payload is refused before any signature work', async () => {
    let verifyCalls = 0
    const counting = { sign: signer.sign, verify: async () => { verifyCalls += 1; return true } }
    const big = `v1.${'A'.repeat(300)}.${'A'.repeat(43)}`
    expect((await verifyTicket(big, counting, clock(NOW_MS))).ok).toBe(false)
    expect(verifyCalls).toBe(0)
  })

  test('a signer that throws yields an error result', async () => {
    const ticket = await issue()
    const broken = { sign: async () => { throw new Error('boom') }, verify: async () => { throw new Error('boom') } }
    expect(await verifyTicket(ticket, broken, clock(NOW_MS))).toEqual({ ok: false, error: 'Ticket could not be verified' })
    expect(await encodeTicket(payload, broken)).toEqual({ ok: false, error: 'Ticket could not be signed' })
  })
})

/** Computed independently with node:crypto + Buffer (not by the code under test). */
const GOLDEN_TICKET =
  'v1.eyJ1aWQiOiJ1c3JfQWJjMTIzIiwiYXZhdGFyIjoiQUFFQ0F3UUZCZ2NJQ1FvTERBME9EdyIsImV4cCI6MTcwMDAwMDA2MH0.CRnmoY3g0OJUiM-OV9yqSpc5UFLSMBHS--6ffn_44ZQ'
