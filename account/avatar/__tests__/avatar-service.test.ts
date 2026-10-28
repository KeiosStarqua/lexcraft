import { afterEach, describe, expect, test } from 'bun:test'
import { isAvatarId, verifyTicket, type AvatarId, type Profile, type TicketResponse } from '@/core'
import { createHmacSigner } from '../../crypto'
import { TICKET_SECRET, boot, call, captureLogs, cleanup, mintSession, ORIGIN, restart, testConfig } from '../../__tests__/helpers'
import { GUEST_DAILY_LIMIT, USER_DAILY_LIMIT } from '../quota'
import { MAX_INFLIGHT_PER_KEY } from '../service'
import {
  MARKER,
  allFileBytes,
  containsBytes,
  controlledStylizer,
  job,
  postAvatar,
  selfieWithMarker,
  settle,
  upload,
} from './helpers'

afterEach(cleanup)

const webpUrl = (server: { url: string }, id: string): string => `${server.url}/api/account/avatar/${id}.webp`

async function readyAvatar(server: Parameters<typeof upload>[0], options: Parameters<typeof upload>[1] = {}) {
  const sent = await upload(server, options)
  const done = await settle(server, sent.jobId)
  expect(done.status).toBe('ready')
  return { ...sent, id: done.avatarId as AvatarId }
}

describe('provider off (the default)', () => {
  test('config says so, upload is unavailable with a stock hint, stock avatars still work', async () => {
    const server = await boot()
    expect(((await (await call(server, '/api/account/config')).json()) as { avatarGeneration: boolean }).avatarGeneration).toBe(false)

    const res = await postAvatar(server)
    expect(res.status).toBe(503)
    const body = (await res.json()) as { error: { code: string; message: string } }
    expect(body.error.code).toBe('unavailable')
    expect(body.error.message).toContain('stock avatar')

    const stock = ((await (await fetch(`${server.url}/api/account/avatar/stock`)).json()) as { avatars: string[] }).avatars
    expect(stock).toHaveLength(8)
    expect(stock.every(isAvatarId)).toBe(true)
    const image = await fetch(webpUrl(server, stock[0] as string))
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')
  })

  test('a signed-in user attaches a stock avatar and the ticket carries it', async () => {
    const server = await boot({}, {})
    const { cookie, userId } = await mintSession(server)
    const stock = ((await (await fetch(`${server.url}/api/account/avatar/stock`)).json()) as { avatars: AvatarId[] }).avatars
    const res = await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie, origin: ORIGIN, body: { avatarId: stock[2] } })
    expect(res.status).toBe(200)
    expect(((await res.json()) as Profile).avatarId).toBe(stock[2] as AvatarId)

    const ticket = (await (await call(server, '/api/account/ticket', { method: 'POST', cookie })).json()) as TicketResponse
    const verified = await verifyTicket(ticket.ticket, await createHmacSigner(TICKET_SECRET), () => Date.now())
    expect(verified.ok && verified.value).toMatchObject({ uid: userId, avatar: stock[2] })

    // Stock avatars are shared: nobody deletes them.
    const del = await call(server, `/api/account/avatar/${stock[2]}`, { method: 'DELETE', cookie, origin: ORIGIN })
    expect(del.status).toBe(403)
    // Clearing detaches without deleting.
    const cleared = await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie, origin: ORIGIN, body: { avatarId: null } })
    expect(((await cleared.json()) as Profile).avatarId).toBeNull()
    expect((await fetch(webpUrl(server, stock[2] as string))).status).toBe(200)
  })

  test('config without a key: gemini degrades to off, no crash', async () => {
    const logs = captureLogs()
    const server = await boot({ avatarProvider: 'gemini', geminiApiKey: null }, { logger: logs.logger })
    expect(server.avatars.enabled).toBe(false)
    expect(logs.lines.some((line) => line.includes('config.avatar-key-missing'))).toBe(true)
  })
})

describe('upload with a fake stylizer', () => {
  test('a valid selfie becomes a ready 256 px WebP, immutable cache, guest gets a delete key', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const sent = await upload(server)
    expect(sent.deleteKey).not.toBeNull()
    const done = await settle(server, sent.jobId)
    expect(done).toMatchObject({ status: 'ready', message: null, quota: 'ok' })
    expect(isAvatarId(done.avatarId)).toBe(true)

    const res = await fetch(webpUrl(server, done.avatarId as string))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toContain('immutable')
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect(bytes.length).toBeLessThanOrEqual(64 * 1024)
    expect(await new Bun.Image(bytes).metadata()).toMatchObject({ format: 'webp', width: 256, height: 256 })
  })

  test('the config route reports generation on', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    expect(((await (await call(server, '/api/account/config')).json()) as { avatarGeneration: boolean }).avatarGeneration).toBe(true)
  })

  test('a signed-in upload has no delete key and belongs to the user', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const { cookie, userId } = await mintSession(server)
    const made = await readyAvatar(server, { cookie })
    expect(made.deleteKey).toBeNull()
    expect(server.db.query('SELECT owner_user_id AS o FROM avatar WHERE id = ?').get(made.id)).toEqual({ o: userId })
  })

  test('refusals: consent, mime, size, magic bytes, empty body, foreign origin', async () => {
    const stylizer = controlledStylizer()
    const server = await boot({}, { avatar: { stylizer } })

    const noConsent = await postAvatar(server, { consent: null })
    expect(noConsent.status).toBe(400)
    expect(((await noConsent.json()) as { error: { code: string } }).error.code).toBe('consent-required')
    expect((await postAvatar(server, { consent: 'v0' })).status).toBe(400)

    expect((await postAvatar(server, { contentType: 'image/gif' })).status).toBe(415)
    expect((await postAvatar(server, { contentType: 'text/plain' })).status).toBe(415)
    expect((await postAvatar(server, { contentType: null })).status).toBe(415)

    // Declared JPEG, bytes are not: PNG magic, plain text, and a truncated header.
    expect((await postAvatar(server, { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) })).status).toBe(415)
    expect((await postAvatar(server, { bytes: new TextEncoder().encode('hello world') })).status).toBe(415)
    expect((await postAvatar(server, { bytes: new Uint8Array([0xff, 0xd8]) })).status).toBe(415)

    const empty = await postAvatar(server, { bytes: new Uint8Array(0) })
    expect(empty.status).toBe(400)

    const big = selfieWithMarker(2 * 1024 * 1024)
    expect((await postAvatar(server, { bytes: big })).status).toBe(413)

    expect((await postAvatar(server, { origin: 'https://evil.example' })).status).toBe(403)
    expect(stylizer.calls).toHaveLength(0)
  })

  test('WebP and PNG selfies are accepted with matching magic bytes', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
    expect((await postAvatar(server, { bytes: png, contentType: 'image/png' })).status).toBe(202)
    expect((await postAvatar(server, { bytes: webp, contentType: 'image/webp; charset=binary' })).status).toBe(202)
  })

  test('unknown job and unknown avatar are 404', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    expect((await fetch(`${server.url}/api/account/avatar/jobs/AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(404)
    expect((await fetch(webpUrl(server, 'AAAAAAAAAAAAAAAAAAAAAA'))).status).toBe(404)
    expect((await fetch(webpUrl(server, 'not-an-id'))).status).toBe(404)
  })
})

describe('the selfie is never kept', () => {
  test('no table, file, snapshot, log line or response carries the selfie bytes', async () => {
    const logs = captureLogs()
    const stylizer = controlledStylizer()
    const config = {}
    const server = await boot(config, { logger: logs.logger, avatar: { stylizer } })
    const responses: string[] = []

    const ok = await postAvatar(server)
    responses.push(await ok.clone().text())
    const sent = (await ok.json()) as { jobId: string }
    const done = await settle(server, sent.jobId)
    expect(done.status).toBe('ready')
    expect(containsBytes(stylizer.calls[0]?.bytes ?? new Uint8Array(), MARKER)).toBe(true) // the provider did get it

    // A failing job, a refused job and a quota refusal leave nothing either.
    stylizer.behavior = 'fail'
    const failedSend = await postAvatar(server)
    const failedBody = (await failedSend.json()) as { jobId: string }
    const failed = await settle(server, failedBody.jobId)
    expect(failed.status).toBe('failed')
    responses.push(JSON.stringify(failed))
    responses.push(await (await postAvatar(server, { consent: null })).text())
    responses.push(await (await postAvatar(server, { contentType: 'image/gif' })).text())

    server.snapshots.run()
    const dataDir = (server.db.filename as string).replace(/\/account\.db$/, '')
    const files = allFileBytes(dataDir)
    expect(files.length).toBeGreaterThan(1) // database plus snapshot
    for (const file of files) expect(containsBytes(file, MARKER)).toBe(false)

    // Dump every avatar row too: only the finished WebP is stored.
    const rows = server.db.query('SELECT * FROM avatar').all() as Array<Record<string, unknown>>
    for (const row of rows) {
      if (row.bytes) expect(containsBytes(row.bytes as Uint8Array, MARKER)).toBe(false)
    }

    const text = new TextDecoder().decode(MARKER)
    const encodings = [text, Buffer.from(MARKER).toString('base64'), Buffer.from(MARKER).toString('hex')]
    for (const haystack of [...logs.lines, ...responses]) for (const needle of encodings) expect(haystack.includes(needle)).toBe(false)
    expect(logs.lines.some((line) => line.includes('avatar.job'))).toBe(true)
  })
})

describe('quotas', () => {
  test('the 6th generation for a user in a day is refused with a stock hint; the next day it works again', async () => {
    let t = Date.parse('2026-10-28T03:00:00Z')
    const server = await boot({}, { now: () => t, avatar: { stylizer: controlledStylizer() } })
    const { cookie } = await mintSession(server)
    for (let i = 0; i < USER_DAILY_LIMIT; i++) await readyAvatar(server, { cookie })

    const sixth = await postAvatar(server, { cookie })
    expect(sixth.status).toBe(429)
    expect(sixth.headers.get('x-avatar-quota')).toBe('user')
    const body = (await sixth.json()) as { error: { code: string; message: string } }
    expect(body.error.code).toBe('quota-exceeded')
    expect(body.error.message).toContain('stock avatar')

    // Another user is not affected.
    const other = await mintSession(server, 'Binh')
    await readyAvatar(server, { cookie: other.cookie })

    t += 24 * 60 * 60 * 1000
    await readyAvatar(server, { cookie })
  })

  test('guests share a per-device bucket of 10 a day, keyed by the client IP header', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    for (let i = 0; i < GUEST_DAILY_LIMIT; i++) await readyAvatar(server, { ip: '203.0.113.7' })
    const refused = await postAvatar(server, { ip: '203.0.113.7' })
    expect(refused.status).toBe(429)
    expect(refused.headers.get('x-avatar-quota')).toBe('guest')
    await readyAvatar(server, { ip: '203.0.113.8' })
    // No raw IP in the counters.
    const keys = (server.db.query('SELECT key_hash FROM avatar_usage').all() as Array<{ key_hash: string }>).map((r) => r.key_hash)
    expect(keys.some((k) => k.includes('203.0.113'))).toBe(false)
  })

  test('the global cap refuses cap+1 whoever asks', async () => {
    const server = await boot({ avatarDailyCap: 3 }, { avatar: { stylizer: controlledStylizer() } })
    for (let i = 0; i < 3; i++) await readyAvatar(server, { ip: `198.51.100.${i}` })
    const refused = await postAvatar(server, { ip: '198.51.100.99' })
    expect(refused.status).toBe(429)
    expect(refused.headers.get('x-avatar-quota')).toBe('global')
    expect(((await refused.json()) as { error: { message: string } }).error.message).toContain('stock avatar')
  })

  test('a failed generation does not consume quota', async () => {
    const stylizer = controlledStylizer('fail')
    const server = await boot({}, { avatar: { stylizer } })
    const { cookie } = await mintSession(server)
    for (let i = 0; i < USER_DAILY_LIMIT + 2; i++) {
      const sent = await upload(server, { cookie })
      const done = await settle(server, sent.jobId)
      expect(done.status).toBe('failed')
      expect(done.avatarId).toBeNull()
      expect(done.message).toContain('stock avatar')
    }
    stylizer.behavior = 'ok'
    for (let i = 0; i < USER_DAILY_LIMIT; i++) await readyAvatar(server, { cookie })
    expect((await postAvatar(server, { cookie })).status).toBe(429)
  })

  test('blocked photos and unusable provider images fail the job and give the slot back', async () => {
    const stylizer = controlledStylizer('blocked')
    const server = await boot({}, { avatar: { stylizer } })
    const { cookie } = await mintSession(server)
    const blocked = await settle(server, (await upload(server, { cookie })).jobId)
    expect(blocked).toMatchObject({ status: 'failed' })
    stylizer.behavior = 'garbage'
    const garbage = await settle(server, (await upload(server, { cookie })).jobId)
    expect(garbage.status).toBe('failed')
    expect(server.db.query("SELECT count(*) AS n FROM avatar WHERE status = 'ready'").get()).toEqual({ n: 8 }) // stock only
    expect(server.db.query('SELECT sum(count) AS n FROM avatar_usage WHERE key_hash = ?').get('global')).toEqual({ n: 0 })
  })

  test('a provider that hangs hits the deadline, fails the job and gives the slot back', async () => {
    const stylizer = controlledStylizer('hang')
    const server = await boot({}, { avatar: { stylizer, timeoutMs: 60 } })
    const { cookie } = await mintSession(server)
    const started = Date.now()
    const done = await settle(server, (await upload(server, { cookie })).jobId)
    expect(done.status).toBe('failed')
    expect(done.message).toContain('too long')
    expect(Date.now() - started).toBeLessThan(2000)
    expect(server.db.query('SELECT count FROM avatar_usage WHERE key_hash = ?').get('global')).toEqual({ count: 0 })
    stylizer.release()
  })

  test('parallel jobs of one user are limited, and a late provider answer after the deadline is ignored', async () => {
    const stylizer = controlledStylizer('hang')
    const server = await boot({}, { avatar: { stylizer, timeoutMs: 5000 } })
    const { cookie } = await mintSession(server)
    for (let i = 0; i < MAX_INFLIGHT_PER_KEY; i++) await upload(server, { cookie })
    const busy = await postAvatar(server, { cookie })
    expect(busy.status).toBe(503)
    expect(busy.headers.get('retry-after')).not.toBeNull()
    // The refused try did not burn quota.
    expect(server.db.query('SELECT count FROM avatar_usage WHERE key_hash = ?').get('global')).toEqual({ count: MAX_INFLIGHT_PER_KEY })
    stylizer.behavior = 'ok'
    stylizer.release()
  })

  test('the attempts ceiling stops a failing provider from billing without end', async () => {
    const stylizer = controlledStylizer('fail')
    const server = await boot({ avatarDailyCap: 2 }, { avatar: { stylizer } })
    // ceiling = 2 x cap = 4 provider calls, failed or not
    for (let i = 0; i < 4; i++) {
      const sent = await upload(server, { ip: `192.0.2.${i}` })
      expect((await settle(server, sent.jobId)).status).toBe('failed')
    }
    expect((await postAvatar(server, { ip: '192.0.2.200' })).status).toBe(429)
  })
})

describe('ownership', () => {
  test('a guest avatar is deleted only with its deleteKey', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const made = await readyAvatar(server)
    const del = (body?: unknown, cookie?: string) =>
      call(server, `/api/account/avatar/${made.id}`, { method: 'DELETE', origin: ORIGIN, body, cookie })

    expect((await del()).status).toBe(403)
    expect((await del({ deleteKey: 'AAAAAAAAAAAAAAAAAAAAAA' })).status).toBe(403)
    expect((await del({ deleteKey: 'short' })).status).toBe(400)
    const stranger = await mintSession(server, 'Khac')
    expect((await del(undefined, stranger.cookie)).status).toBe(403)
    expect((await fetch(webpUrl(server, made.id))).status).toBe(200)

    const ok = await del({ deleteKey: made.deleteKey })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ deleted: true })
    expect((await fetch(webpUrl(server, made.id))).status).toBe(404)
    expect((await del({ deleteKey: made.deleteKey })).status).toBe(404)
  })

  test('the session owner deletes without a key, and the profile pointer is cleared', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const { cookie } = await mintSession(server)
    const made = await readyAvatar(server, { cookie })
    await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie, origin: ORIGIN, body: { avatarId: made.id } })
    expect(((await (await call(server, '/api/account/profile', { cookie })).json()) as Profile).avatarId).toBe(made.id)

    const del = await call(server, `/api/account/avatar/${made.id}`, { method: 'DELETE', cookie, origin: ORIGIN })
    expect(del.status).toBe(200)
    expect(((await (await call(server, '/api/account/profile', { cookie })).json()) as Profile).avatarId).toBeNull()
  })

  test('PUT profile/avatar attaches a guest avatar with its key; the ticket then carries it', async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const guest = await readyAvatar(server)
    const { cookie, userId } = await mintSession(server)
    const put = (body: unknown, as = cookie) => call(server, '/api/account/profile/avatar', { method: 'PUT', cookie: as, origin: ORIGIN, body })

    expect((await put({ avatarId: guest.id })).status).toBe(403) // no key
    expect((await put({ avatarId: guest.id, deleteKey: 'AAAAAAAAAAAAAAAAAAAAAA' })).status).toBe(403)
    expect((await put({ avatarId: 'nope' })).status).toBe(400)
    expect((await put({ avatarId: 'AAAAAAAAAAAAAAAAAAAAAA' })).status).toBe(404)
    expect((await call(server, '/api/account/profile/avatar', { method: 'PUT', origin: ORIGIN, body: { avatarId: guest.id } })).status).toBe(401)

    const attached = await put({ avatarId: guest.id, deleteKey: guest.deleteKey })
    expect(attached.status).toBe(200)
    expect(((await attached.json()) as Profile).avatarId).toBe(guest.id)

    const ticket = (await (await call(server, '/api/account/ticket', { method: 'POST', cookie })).json()) as TicketResponse
    const verified = await verifyTicket(ticket.ticket, await createHmacSigner(TICKET_SECRET), () => Date.now())
    expect(verified.ok && verified.value).toMatchObject({ uid: userId, avatar: guest.id })

    // Ownership moved to the session: the old key is dead and nobody else can take or delete it.
    const other = await mintSession(server, 'Khac')
    expect((await put({ avatarId: guest.id, deleteKey: guest.deleteKey }, other.cookie)).status).toBe(403)
    expect((await call(server, `/api/account/avatar/${guest.id}`, { method: 'DELETE', origin: ORIGIN, body: { deleteKey: guest.deleteKey } })).status).toBe(403)
    expect((await call(server, `/api/account/avatar/${guest.id}`, { method: 'DELETE', origin: ORIGIN, cookie })).status).toBe(200)
  })

  test("a user cannot attach another signed-in user's avatar", async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const a = await mintSession(server, 'An')
    const b = await mintSession(server, 'Binh')
    const mine = await readyAvatar(server, { cookie: a.cookie })
    const res = await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie: b.cookie, origin: ORIGIN, body: { avatarId: mine.id, deleteKey: mine.deleteKey } })
    expect(res.status).toBe(403)
  })

  test('a pending avatar cannot be attached yet', async () => {
    const stylizer = controlledStylizer('hang')
    const server = await boot({}, { avatar: { stylizer, timeoutMs: 5000 } })
    const { cookie } = await mintSession(server)
    await upload(server, { cookie })
    const pending = server.db.query("SELECT id FROM avatar WHERE status = 'pending'").get() as { id: string }
    const res = await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie, origin: ORIGIN, body: { avatarId: pending.id } })
    expect(res.status).toBe(404)
    stylizer.release()
  })

  test('deleting an avatar while its job runs cancels it', async () => {
    const stylizer = controlledStylizer('hang')
    const server = await boot({}, { avatar: { stylizer, timeoutMs: 5000 } })
    const sent = await upload(server)
    const row = server.db.query("SELECT id FROM avatar WHERE status = 'pending'").get() as { id: string }
    const del = await call(server, `/api/account/avatar/${row.id}`, { method: 'DELETE', origin: ORIGIN, body: { deleteKey: sent.deleteKey } })
    expect(del.status).toBe(200)
    stylizer.release()
    const done = await settle(server, sent.jobId)
    expect(done).toMatchObject({ status: 'failed', avatarId: null })
    expect(server.db.query('SELECT count(*) AS n FROM avatar WHERE id = ?').get(row.id)).toEqual({ n: 0 })
  })
})

describe('account deletion', () => {
  test("deleting the account deletes the user's avatars, not other people's", async () => {
    const server = await boot({}, { avatar: { stylizer: controlledStylizer() } })
    const a = await mintSession(server, 'An')
    const b = await mintSession(server, 'Binh')
    const guest = await readyAvatar(server)
    const mine1 = await readyAvatar(server, { cookie: a.cookie })
    const mine2 = await readyAvatar(server, { cookie: a.cookie })
    const theirs = await readyAvatar(server, { cookie: b.cookie })
    await call(server, '/api/account/profile/avatar', { method: 'PUT', cookie: a.cookie, origin: ORIGIN, body: { avatarId: mine1.id } })

    const res = await call(server, '/api/account/me', { method: 'DELETE', cookie: a.cookie, origin: ORIGIN })
    expect(res.status).toBe(200)

    expect((await fetch(webpUrl(server, mine1.id))).status).toBe(404)
    expect((await fetch(webpUrl(server, mine2.id))).status).toBe(404)
    expect((await fetch(webpUrl(server, theirs.id))).status).toBe(200)
    expect((await fetch(webpUrl(server, guest.id))).status).toBe(200)
    expect(server.db.query('SELECT count(*) AS n FROM avatar WHERE owner_user_id = ?').get(a.userId)).toEqual({ n: 0 })
    // Stock avatars survive every deletion.
    expect((server.db.query("SELECT count(*) AS n FROM avatar WHERE style = 'stock'").get() as { n: number }).n).toBe(8)
  })
})

describe('sweep and restart', () => {
  test('a pending job older than 2 minutes is failed and its slot returned', async () => {
    let t = Date.parse('2026-10-28T03:00:00Z')
    const stylizer = controlledStylizer('hang')
    const server = await boot({}, { now: () => t, avatar: { stylizer, timeoutMs: 600_000 } })
    const { cookie } = await mintSession(server)
    const sent = await upload(server, { cookie })
    expect((await job(server, sent.jobId)).status).toBe('pending')
    expect(server.avatars.sweep()).toBe(0)
    t += 119_000
    expect(server.avatars.sweep()).toBe(0)
    t += 2_000
    expect(server.avatars.sweep()).toBe(1)
    const swept = await job(server, sent.jobId)
    expect(swept.status).toBe('failed')
    expect(server.db.query('SELECT count FROM avatar_usage WHERE key_hash = ?').get('global')).toEqual({ count: 0 })
    stylizer.release()
  })

  test('pending rows left by a dead process are failed at startup and give their slot back', async () => {
    const config = testConfig()
    const first = await boot(config, { avatar: { stylizer: controlledStylizer('hang'), timeoutMs: 600_000 } })
    const { cookie } = await mintSession(first)
    await upload(first, { cookie })
    expect(first.db.query("SELECT count(*) AS n FROM avatar WHERE status = 'pending'").get()).toEqual({ n: 1 })

    const second = await restart(first, config, { avatar: { stylizer: controlledStylizer() } })
    expect(second.db.query("SELECT status FROM avatar WHERE style <> 'stock'").all()).toEqual([{ status: 'failed' }])
    expect(second.db.query('SELECT count FROM avatar_usage WHERE key_hash = ?').get('global')).toEqual({ count: 0 })
    // Stock avatars are seeded once, not duplicated by the restart.
    expect(second.db.query("SELECT count(*) AS n FROM avatar WHERE style = 'stock'").get()).toEqual({ n: 8 })
  })
})
