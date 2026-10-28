import { Database } from 'bun:sqlite'
import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { isProfile, verifyTicket, type Profile, type TicketResponse } from '@/core'
import { createHmacSigner } from '../crypto'
import type { UserEraser } from '../erase'
import {
  INTERNAL_TOKEN,
  ORIGIN,
  TICKET_SECRET,
  boot,
  call,
  captureLogs,
  cleanup,
  mintSession,
  restart,
  testConfig,
} from './helpers'

/**
 * Integration tests of the account service (plan A1): a real Bun server on
 * an ephemeral port, a temp SQLite file, real Better Auth. No network, no
 * Google credentials.
 */

afterEach(cleanup)

const T0 = 1_800_000_000_000

describe('health and config', () => {
  test('healthz answers ok; config says Google and avatars are off by default', async () => {
    const server = await boot()
    const health = await call(server, '/api/account/healthz')
    expect(health.status).toBe(200)
    expect(await health.text()).toBe('ok')
    expect(health.headers.get('cache-control')).toBe('no-store')
    const config = await call(server, '/api/account/config')
    expect(await config.json()).toEqual({ google: false, avatarGeneration: false })
  })

  test('Better Auth answers /api/auth/ok', async () => {
    const server = await boot()
    const res = await call(server, '/api/auth/ok')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  test('unknown paths are 404, wrong methods 405 with Allow', async () => {
    const server = await boot()
    expect((await call(server, '/nope')).status).toBe(404)
    expect((await call(server, '/api/account/nope')).status).toBe(404)
    const res = await call(server, '/api/account/healthz', { method: 'POST' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET')
  })
})

describe('profile', () => {
  test('a new account has a profile seeded from the given name', async () => {
    const server = await boot()
    const { cookie, userId } = await mintSession(server, 'Hoa Mai Nguyen', 'Mai')
    const res = await call(server, '/api/account/profile', { cookie })
    expect(res.status).toBe(200)
    const profile = (await res.json()) as Profile
    expect(isProfile(profile)).toBe(true)
    expect(profile).toMatchObject({ userId, nickname: 'Mai', avatarId: null, ageAffirmedAt: null })
  })

  test('without a usable name the nickname is "Khách"', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server, 'x', null)
    const profile = (await (await call(server, '/api/account/profile', { cookie })).json()) as Profile
    expect(profile.nickname).toBe('Khách')
  })

  test('PUT sanitises the nickname, persists it, and affirms age once', async () => {
    let clock = T0
    const server = await boot({}, { now: () => clock })
    const { cookie } = await mintSession(server)

    const put = await call(server, '/api/account/profile', { method: 'PUT', cookie, body: { nickname: '  Bé\u0000  Na\u200b  Lê  ' } })
    expect(put.status).toBe(200)
    expect(((await put.json()) as Profile).nickname).toBe('Bé Na Lê')
    const read = (await (await call(server, '/api/account/profile', { cookie })).json()) as Profile
    expect(read.nickname).toBe('Bé Na Lê')

    clock = T0 + 5000
    const affirmed = (await (await call(server, '/api/account/profile', { method: 'PUT', cookie, body: { ageAffirmed: true } })).json()) as Profile
    expect(affirmed.ageAffirmedAt).toBe(T0 + 5000)
    clock = T0 + 9000
    const again = (await (await call(server, '/api/account/profile', { method: 'PUT', cookie, body: { ageAffirmed: true } })).json()) as Profile
    expect(again.ageAffirmedAt).toBe(T0 + 5000)
    expect(again.nickname).toBe('Bé Na Lê')
  })

  test('PUT refuses bad bodies', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    const put = (body: unknown) => call(server, '/api/account/profile', { method: 'PUT', cookie, body })
    expect((await put({ nickname: '   ' })).status).toBe(400)
    expect((await put({ nickname: 5 })).status).toBe(400)
    expect((await put({ ageAffirmed: false })).status).toBe(400)
    expect((await put({ userId: 'someone-else' })).status).toBe(400)
    expect((await put({})).status).toBe(400)
    const bad = await fetch(`${server.url}/api/account/profile`, { method: 'PUT', headers: { cookie }, body: '{nope' })
    expect(bad.status).toBe(400)
    const big = await fetch(`${server.url}/api/account/profile`, { method: 'PUT', headers: { cookie }, body: JSON.stringify({ nickname: 'x'.repeat(5000) }) })
    expect(big.status).toBe(413)
  })

  test('a user only ever sees their own profile', async () => {
    const server = await boot()
    const a = await mintSession(server, 'Anh')
    const b = await mintSession(server, 'Binh')
    await call(server, '/api/account/profile', { method: 'PUT', cookie: a.cookie, body: { nickname: 'AnhA' } })
    const seenByB = (await (await call(server, '/api/account/profile', { cookie: b.cookie })).json()) as Profile
    expect(seenByB).toMatchObject({ userId: b.userId, nickname: 'Binh' })
  })
})

describe('ticket', () => {
  test('returns a ticket that verifyTicket accepts, and rejects after 60 seconds or with another secret', async () => {
    const server = await boot({}, { now: () => T0 })
    const { cookie, userId } = await mintSession(server)
    const res = await call(server, '/api/account/ticket', { method: 'POST', cookie })
    expect(res.status).toBe(200)
    const body = (await res.json()) as TicketResponse
    expect(body.expiresAt).toBe(Math.floor(T0 / 1000) * 1000 + 60_000)

    const signer = await createHmacSigner(TICKET_SECRET)
    const ok = await verifyTicket(body.ticket, signer, () => T0 + 1000)
    expect(ok.ok && ok.value).toMatchObject({ uid: userId, avatar: null })
    expect((await verifyTicket(body.ticket, signer, () => T0 + 59_000)).ok).toBe(true)
    expect((await verifyTicket(body.ticket, signer, () => T0 + 61_000)).ok).toBe(false)
    const other = await createHmacSigner('some-other-secret-0123456789abcdefghij')
    expect((await verifyTicket(body.ticket, other, () => T0 + 1000)).ok).toBe(false)
  })

  test('without ACCOUNT_TICKET_SECRET the route answers 503, not a crash', async () => {
    const server = await boot({ ticketSecret: null })
    const { cookie } = await mintSession(server)
    const res = await call(server, '/api/account/ticket', { method: 'POST', cookie })
    expect(res.status).toBe(503)
  })
})

describe('authentication', () => {
  test('profile, ticket and delete need a session: 401', async () => {
    const server = await boot()
    expect((await call(server, '/api/account/profile')).status).toBe(401)
    expect((await call(server, '/api/account/profile', { method: 'PUT', body: { nickname: 'A' } })).status).toBe(401)
    expect((await call(server, '/api/account/ticket', { method: 'POST' })).status).toBe(401)
    expect((await call(server, '/api/account/me', { method: 'DELETE' })).status).toBe(401)
    expect((await call(server, '/api/account/profile', { cookie: 'better-auth.session_token=forged.value' })).status).toBe(401)
  })

  test('a session cookie signed with another secret is rejected', async () => {
    const a = await boot()
    const b = await boot({ betterAuthSecret: 'another-auth-secret-0123456789abcdef012' })
    const { cookie } = await mintSession(a)
    expect((await call(b, '/api/account/profile', { cookie })).status).toBe(401)
  })
})

describe('origin policy', () => {
  test('cross-origin writes are refused; same-origin and origin-less pass', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    const evil = 'https://evil.example'
    expect((await call(server, '/api/account/ticket', { method: 'POST', cookie, origin: evil })).status).toBe(403)
    expect((await call(server, '/api/account/profile', { method: 'PUT', cookie, origin: evil, body: { nickname: 'Hack' } })).status).toBe(403)
    expect((await call(server, '/api/account/me', { method: 'DELETE', cookie, origin: evil })).status).toBe(403)
    // The refused calls changed nothing.
    expect(((await (await call(server, '/api/account/profile', { cookie })).json()) as Profile).nickname).not.toBe('Hack')

    expect((await call(server, '/api/account/ticket', { method: 'POST', cookie, origin: ORIGIN })).status).toBe(200)
    expect((await call(server, '/api/account/ticket', { method: 'POST', cookie })).status).toBe(200)
    // Reads are not origin-checked.
    expect((await call(server, '/api/account/profile', { cookie, origin: evil })).status).toBe(200)
  })
})

describe('DELETE /api/account/me', () => {
  test('removes user, sessions and profile, runs every eraser first, and clears the cookie', async () => {
    const order: string[] = []
    const probe: UserEraser = {
      name: 'probe',
      run(userId, { db }) {
        const user = db.query('SELECT id FROM user WHERE id = ?').get(userId)
        const profile = db.query('SELECT user_id FROM profile WHERE user_id = ?').get(userId)
        order.push(`probe user=${user ? 'present' : 'gone'} profile=${profile ? 'present' : 'gone'}`)
      },
    }
    const server = await boot({}, { erasers: [probe] })
    const a = await mintSession(server, 'Anh')
    const b = await mintSession(server, 'Binh')

    const res = await call(server, '/api/account/me', { method: 'DELETE', cookie: a.cookie })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ deleted: true })
    expect(res.headers.getSetCookie().some((c) => /session_token=;/.test(c) && /Max-Age=0/i.test(c))).toBe(true)

    // The built-in profile eraser ran before the probe, and the user still existed when it ran.
    expect(order).toEqual(['probe user=present profile=gone'])
    const count = (sql: string, id: string) => (server.db.query<{ n: number }, [string]>(sql).get(id) as { n: number }).n
    expect(count('SELECT count(*) AS n FROM user WHERE id = ?', a.userId)).toBe(0)
    expect(count('SELECT count(*) AS n FROM session WHERE userId = ?', a.userId)).toBe(0)
    expect(count('SELECT count(*) AS n FROM profile WHERE user_id = ?', a.userId)).toBe(0)
    expect((await call(server, '/api/account/profile', { cookie: a.cookie })).status).toBe(401)

    // The other user is untouched.
    expect(count('SELECT count(*) AS n FROM user WHERE id = ?', b.userId)).toBe(1)
    expect((await call(server, '/api/account/profile', { cookie: b.cookie })).status).toBe(200)
  })

  test('a failing eraser aborts the deletion: nothing is half-erased silently', async () => {
    const failing: UserEraser = {
      name: 'failing',
      run() {
        throw new Error('disk full')
      },
    }
    const logs = captureLogs()
    const server = await boot({}, { erasers: [failing], logger: logs.logger })
    const { cookie, userId } = await mintSession(server)
    const res = await call(server, '/api/account/me', { method: 'DELETE', cookie })
    expect(res.status).toBe(500)
    expect(server.db.query('SELECT id FROM user WHERE id = ?').get(userId)).not.toBeNull()
    expect(logs.lines.some((line) => line.includes('account.erase.failed') && line.includes('failing'))).toBe(true)
  })

  test("Better Auth's own delete-user route runs the same erasers", async () => {
    const seen: string[] = []
    const probe: UserEraser = { name: 'probe', run: (userId) => void seen.push(userId) }
    const server = await boot({}, { erasers: [probe] })
    const { cookie, userId } = await mintSession(server)
    const res = await call(server, '/api/auth/delete-user', { method: 'POST', cookie, origin: ORIGIN, body: {} })
    expect(res.status).toBe(200)
    expect(seen).toEqual([userId])
    expect(server.db.query('SELECT id FROM user WHERE id = ?').get(userId)).toBeNull()
  })
})

describe('Google sign-in availability', () => {
  const signIn = (server: Awaited<ReturnType<typeof boot>>) =>
    call(server, '/api/auth/sign-in/social', { method: 'POST', origin: ORIGIN, body: { provider: 'google', callbackURL: '/' } })

  test('without Google env /config says google:false and the social sign-in is not offered', async () => {
    const server = await boot()
    expect(((await (await call(server, '/api/account/config')).json()) as { google: boolean }).google).toBe(false)
    const res = await signIn(server)
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(await res.text()).not.toContain('accounts.google.com')
  })

  test('with fake Google env the redirect URL ends in /api/auth/callback/google on BETTER_AUTH_URL', async () => {
    const server = await boot({ googleClientId: 'fake-client-id.apps.googleusercontent.com', googleClientSecret: 'fake-secret' })
    expect(((await (await call(server, '/api/account/config')).json()) as { google: boolean }).google).toBe(true)
    const res = await signIn(server)
    expect(res.status).toBe(200)
    const { url, redirect } = (await res.json()) as { url: string; redirect: boolean }
    expect(redirect).toBe(true)
    const target = new URL(url)
    expect(target.host).toBe('accounts.google.com')
    expect(target.searchParams.get('client_id')).toBe('fake-client-id.apps.googleusercontent.com')
    expect(target.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/google`)
    expect(target.searchParams.get('scope')?.split(' ').sort()).toEqual(['email', 'openid', 'profile'])
  })

  test('e-mail and password sign-in is off', async () => {
    const server = await boot()
    const res = await call(server, '/api/auth/sign-in/email', { method: 'POST', origin: ORIGIN, body: { email: 'a@b.test', password: 'password1234' } })
    expect(res.status).toBeGreaterThanOrEqual(400)
    const up = await call(server, '/api/auth/sign-up/email', { method: 'POST', origin: ORIGIN, body: { email: 'a@b.test', password: 'password1234', name: 'A' } })
    expect(up.status).toBeGreaterThanOrEqual(400)
    expect(server.db.query('SELECT count(*) AS n FROM user').get()).toEqual({ n: 0 })
  })

  test('Better Auth rate limiting keys on the Cloudflare client IP header', async () => {
    const server = await boot()
    const hit = (ip: string) =>
      call(server, '/api/auth/sign-in/social', { method: 'POST', origin: ORIGIN, headers: { 'cf-connecting-ip': ip }, body: { provider: 'google', callbackURL: '/' } })
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) statuses.push((await hit('203.0.113.7')).status)
    expect(statuses).toContain(429)
    expect((await hit('198.51.100.9')).status).not.toBe(429)
  })

  test('sessions last 90 days', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    const row = server.db.query<{ expires_at: number | string; created_at: number | string }, []>('SELECT expiresAt AS expires_at, createdAt AS created_at FROM session').get() as {
      expires_at: number | string
      created_at: number | string
    }
    const days = (new Date(row.expires_at).getTime() - new Date(row.created_at).getTime()) / 86_400_000
    expect(Math.round(days)).toBe(90)
    expect(cookie).toContain('session_token')
  })
})

describe('dev session route', () => {
  const devConfig = { dev: true, betterAuthUrl: 'http://localhost:3000', allowedOrigins: ['http://localhost:3000'] }

  test('absent unless LEXCRAFT_DEV=1', async () => {
    const server = await boot()
    expect(server.auth.devSession).toBeNull()
    const res = await call(server, '/api/account/dev/session', { method: 'POST', body: { name: 'Hoa' } })
    expect(res.status).toBe(404)
    // Not reachable through Better Auth's own router either.
    expect((await call(server, '/api/auth/dev/session', { method: 'POST', body: { name: 'Hoa' } })).status).toBe(404)
    expect(server.db.query('SELECT count(*) AS n FROM user').get()).toEqual({ n: 0 })
  })

  test('in dev it creates a user and a real session cookie that unlocks the profile', async () => {
    const server = await boot(devConfig)
    const res = await call(server, '/api/account/dev/session', { method: 'POST', body: { name: 'Hoa Mai' } })
    expect(res.status).toBe(200)
    const seeded = (await res.json()) as Profile
    expect(isProfile(seeded)).toBe(true)
    expect(seeded.nickname).toBe('Hoa Mai')
    const cookie = res.headers.getSetCookie().map((c) => (c.split(';')[0] as string).trim()).join('; ')
    expect(cookie).toContain('session_token=')

    const profile = (await (await call(server, '/api/account/profile', { cookie })).json()) as Profile
    expect(profile).toEqual(seeded)
    expect((await call(server, '/api/account/ticket', { method: 'POST', cookie })).status).toBe(200)
    expect((await call(server, '/api/account/dev/session', { method: 'POST', body: { name: '   ' } })).status).toBe(400)
  })

  test('the dev server refuses a non-loopback BETTER_AUTH_URL or HOST', async () => {
    await expect(boot({ ...devConfig, betterAuthUrl: 'https://lexcraft.test' })).rejects.toThrow(/loopback/)
    await expect(boot({ ...devConfig, hostname: '0.0.0.0' })).rejects.toThrow(/loopback/)
  })
})

describe('internal routes', () => {
  const internal = (server: Awaited<ReturnType<typeof boot>>, path: string, headers: Record<string, string> = {}, method = 'POST') =>
    call(server, path, { method, headers })

  test('without the bearer token everything under /api/account/internal/ is 401', async () => {
    const server = await boot()
    expect((await internal(server, '/api/account/internal/matches')).status).toBe(401)
    expect((await internal(server, '/api/account/internal/anything', {}, 'GET')).status).toBe(401)
    expect((await internal(server, '/api/account/internal/matches', { authorization: 'Bearer wrong-token' })).status).toBe(401)
    expect((await internal(server, '/api/account/internal/matches', { authorization: `Basic ${INTERNAL_TOKEN}` })).status).toBe(401)
    expect((await internal(server, '/api/account/internal/matches', { authorization: `Bearer ${INTERNAL_TOKEN}x` })).status).toBe(401)
  })

  test('a session cookie is not a bearer token', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    const res = await call(server, '/api/account/internal/matches', { method: 'POST', cookie })
    expect(res.status).toBe(401)
  })

  test('with the token the stub answers 501 and unknown internal paths 404', async () => {
    const server = await boot()
    const auth = { authorization: `Bearer ${INTERNAL_TOKEN}` }
    expect((await internal(server, '/api/account/internal/matches', auth)).status).toBe(501)
    expect((await internal(server, '/api/account/internal/nothing', auth)).status).toBe(404)
  })

  test('with no token configured the internal routes stay closed', async () => {
    const server = await boot({ internalToken: null })
    const res = await internal(server, '/api/account/internal/matches', { authorization: `Bearer ${INTERNAL_TOKEN}` })
    expect(res.status).toBe(401)
  })
})

describe('stubs for later units', () => {
  test('matches and avatar answer 501 until F2 and V1', async () => {
    const server = await boot()
    const { cookie } = await mintSession(server)
    expect((await call(server, '/api/account/matches', { cookie })).status).toBe(501)
    expect((await call(server, '/api/account/avatar', { method: 'POST', cookie })).status).toBe(501)
    expect((await call(server, '/api/account/avatar/jobs/abc', { cookie })).status).toBe(501)
    expect((await call(server, '/api/account/avatar/AAAAAAAAAAAAAAAAAAAAAA.webp')).status).toBe(501)
    expect((await call(server, '/api/account/avatar/AAAAAAAAAAAAAAAAAAAAAA', { method: 'DELETE', cookie })).status).toBe(501)
    expect((await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie, body: { avatarId: null } })).status).toBe(501)
  })

  test('avatarGeneration follows the injected hook', async () => {
    const server = await boot({}, { avatarGeneration: () => true })
    expect(((await (await call(server, '/api/account/config')).json()) as { avatarGeneration: boolean }).avatarGeneration).toBe(true)
  })
})

describe('persistence', () => {
  test('a profile and its session survive a restart on the same file', async () => {
    const config = testConfig()
    const first = await boot(config)
    const { cookie, userId } = await mintSession(first)
    await call(first, '/api/account/profile', { method: 'PUT', cookie, body: { nickname: 'Giữ Lại', ageAffirmed: true } })
    const second = await restart(first, config)
    const profile = (await (await call(second, '/api/account/profile', { cookie })).json()) as Profile
    expect(profile).toMatchObject({ userId, nickname: 'Giữ Lại' })
    expect(profile.ageAffirmedAt).not.toBeNull()
    // Migrations are idempotent: nothing was applied twice.
    expect(second.db.query('SELECT count(*) AS n FROM schema_migrations').get()).toEqual({ n: 1 })
  })

  test('the database runs in WAL mode with foreign keys on', async () => {
    const server = await boot()
    expect(server.db.query('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' })
    expect(server.db.query('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
  })

  test('a snapshot file appears at start and opens as a database', async () => {
    const server = await boot({}, { now: () => T0 })
    const { cookie } = await mintSession(server)
    await call(server, '/api/account/profile', { method: 'PUT', cookie, body: { nickname: 'Ảnh Chụp' } })
    const [started] = server.snapshots.list()
    expect(started).toBeDefined()

    const file = server.snapshots.run()
    expect(existsSync(file)).toBe(true)
    const copy = new Database(file, { readonly: true })
    try {
      expect(copy.query('SELECT nickname FROM profile').get()).toEqual({ nickname: 'Ảnh Chụp' })
      expect(copy.query('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    } finally {
      copy.close()
    }
  })

  test('the snapshot timer runs on its interval', async () => {
    const server = await boot({}, { snapshotIntervalMs: 30 })
    await Bun.sleep(200)
    expect(server.snapshots.list().length).toBeGreaterThanOrEqual(1)
  })
})

describe('logs', () => {
  test('one JSON line per event, and never an e-mail, token, ticket or nickname', async () => {
    const logs = captureLogs()
    const server = await boot({ googleClientId: 'fake-id', googleClientSecret: 'fake-secret' }, { logger: logs.logger })
    const { cookie } = await mintSession(server, 'Tên Bí Mật', 'Tên Bí Mật')
    await call(server, '/api/account/profile', { method: 'PUT', cookie, body: { nickname: 'Biệt Danh Riêng' } })
    const ticket = (await (await call(server, '/api/account/ticket', { method: 'POST', cookie })).json()) as TicketResponse
    await call(server, '/api/account/internal/matches', { method: 'POST', headers: { authorization: `Bearer ${INTERNAL_TOKEN}` } })
    await call(server, '/api/auth/sign-in/social', { method: 'POST', origin: ORIGIN, body: { provider: 'google', callbackURL: '/' } })
    await call(server, '/api/account/me', { method: 'DELETE', cookie })

    expect(logs.lines.length).toBeGreaterThan(0)
    for (const line of logs.lines) expect(() => JSON.parse(line)).not.toThrow()
    const all = logs.lines.join('\n')
    for (const secret of ['Tên Bí Mật', 'Biệt Danh Riêng', '@example.test', ticket.ticket, cookie, INTERNAL_TOKEN, TICKET_SECRET, 'fake-secret']) {
      expect(all).not.toContain(secret)
    }
    expect(all).toContain('account.deleted')
  })
})
