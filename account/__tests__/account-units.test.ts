import { Database } from 'bun:sqlite'
import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { base64UrlToBytes, createTicketPayload, encodeTicket, verifyTicket } from '@/core'
import { createHmacSigner, safeEqual } from '../crypto'
import { BACKUPS_KEPT, createSnapshotter, newestSnapshotAge, openDatabase, runMigrations } from '../db'
import { createEraseRegistry, type UserEraser } from '../erase'
import { MIGRATIONS } from '../migrations'
import { buildRoutes, createRouter } from '../routes'
import { cleanup, tempDir } from './helpers'

afterEach(cleanup)

describe('migrations runner', () => {
  test('applies each migration once, in version order', () => {
    const db = openDatabase(':memory:')
    const migrations = [
      { version: 20, name: 'b', sql: 'CREATE TABLE b (x INTEGER)' },
      { version: 10, name: 'a', sql: 'CREATE TABLE a (x INTEGER)' },
    ]
    expect(runMigrations(db, migrations)).toEqual([10, 20])
    expect(runMigrations(db, migrations)).toEqual([])
    expect(db.query('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual([{ version: 10 }, { version: 20 }])
  })

  test('a failing migration rolls back and is not recorded', () => {
    const db = openDatabase(':memory:')
    const bad = { version: 1, name: 'bad', sql: 'CREATE TABLE t (x INTEGER); CREATE TABLE t (x INTEGER)' }
    expect(() => runMigrations(db, [bad])).toThrow()
    expect(db.query("SELECT name FROM sqlite_master WHERE name = 't'").get()).toBeNull()
    expect(db.query('SELECT count(*) AS n FROM schema_migrations').get()).toEqual({ n: 0 })
  })

  test('duplicate versions are refused', () => {
    const db = openDatabase(':memory:')
    expect(() => runMigrations(db, [{ version: 1, name: 'a', sql: 'SELECT 1' }, { version: 1, name: 'b', sql: 'SELECT 1' }])).toThrow(/Duplicate/)
  })

  test('the built-in list is strictly ascending and uses reserved numbers', () => {
    const versions = MIGRATIONS.map((m) => m.version)
    expect(versions).toEqual([...versions].sort((a, b) => a - b))
    expect(new Set(versions).size).toBe(versions.length)
    expect(versions[0]).toBe(1)
  })
})

describe('snapshots', () => {
  test('writes a readable copy, keeps the newest 14, and ignores other files', () => {
    const dir = join(tempDir(), 'backups')
    const db = openDatabase(join(tempDir(), 'a.db'))
    db.exec('CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (7)')
    let clock = Date.UTC(2026, 9, 1)
    const snaps = createSnapshotter(db, dir, () => clock)
    for (let i = 0; i < BACKUPS_KEPT + 3; i++) {
      snaps.run()
      clock += 86_400_000
    }
    writeFileSync(join(dir, 'notes.txt'), 'keep me')
    expect(snaps.list()).toHaveLength(BACKUPS_KEPT)
    expect(snaps.list()[0]).toContain('20261017')
    expect(readdirSync(dir).filter((n) => n.endsWith('.partial'))).toEqual([])
    expect(existsSync(join(dir, 'notes.txt'))).toBe(true)
    const copy = new Database(snaps.list()[0] as string, { readonly: true })
    expect(copy.query('SELECT x FROM t').get()).toEqual({ x: 7 })
    copy.close()
  })

  test('newestSnapshotAge is null with none and grows with time', () => {
    const dir = join(tempDir(), 'backups')
    const db = openDatabase(':memory:')
    const snaps = createSnapshotter(db, dir)
    expect(newestSnapshotAge(snaps, Date.now())).toBeNull()
    snaps.run()
    const age = newestSnapshotAge(snaps, Date.now() + 10_000) as number
    expect(age).toBeGreaterThanOrEqual(9_000)
  })
})

describe('erase registry', () => {
  test('runs erasers in order, aborts on the first failure', async () => {
    const db = openDatabase(':memory:')
    const seen: string[] = []
    const ok = (name: string): UserEraser => ({ name, run: (id) => void seen.push(`${name}:${id}`) })
    const boom: UserEraser = { name: 'boom', run: () => { throw new Error('x') } }
    await createEraseRegistry([ok('a'), ok('b')], { db, now: Date.now }, () => {}).run('u1')
    expect(seen).toEqual(['a:u1', 'b:u1'])
    seen.length = 0
    await expect(createEraseRegistry([ok('a'), boom, ok('c')], { db, now: Date.now }, () => {}).run('u2')).rejects.toThrow('x')
    expect(seen).toEqual(['a:u2'])
  })
})

describe('router', () => {
  const route = (method: 'GET' | 'POST', path: string) => ({ method, path, handle: () => new Response('x') })
  const match = createRouter([route('GET', '/a'), route('POST', '/a'), route('GET', '/avatar/:id.webp'), route('GET', '/jobs/:jobId')])

  test('exact, parameter and suffix routes', () => {
    expect(match('GET', '/a').kind).toBe('found')
    const webp = match('GET', '/avatar/AbC-_123.webp')
    expect(webp.kind === 'found' && webp.params).toEqual({ id: 'AbC-_123' })
    const job = match('GET', '/jobs/j1')
    expect(job.kind === 'found' && job.params).toEqual({ jobId: 'j1' })
    expect(match('GET', '/avatar/x.png').kind).toBe('none')
    expect(match('GET', '/avatar/a/b.webp').kind).toBe('none')
  })

  test('HEAD uses the GET route, other methods report Allow', () => {
    expect(match('HEAD', '/a').kind).toBe('found')
    expect(match('DELETE', '/a')).toEqual({ kind: 'method', allow: ['GET', 'POST'] })
    expect(match('GET', '/zzz').kind).toBe('none')
  })

  test('the dev route is registered only for dev, and every route path is under /api/account/', () => {
    const paths = (dev: boolean) => buildRoutes({ dev }).map((r) => `${r.method} ${r.path}`)
    expect(paths(false)).not.toContain('POST /api/account/dev/session')
    expect(paths(true)).toContain('POST /api/account/dev/session')
    for (const entry of paths(true)) expect(entry.split(' ')[1]).toStartWith('/api/account/')
    expect(new Set(paths(true)).size).toBe(paths(true).length)
  })
})

describe('crypto', () => {
  test('HMAC signer round-trips tickets and rejects tampering', async () => {
    const signer = await createHmacSigner('unit-secret-0123456789abcdef0123456789')
    const sig = await signer.sign('message')
    expect(base64UrlToBytes(sig)).toHaveLength(32)
    expect(await signer.verify('message', sig)).toBe(true)
    expect(await signer.verify('messagE', sig)).toBe(false)
    expect(await signer.verify('message', 'not*base64')).toBe(false)
    const ticket = await encodeTicket(createTicketPayload('user-1', null, 1_800_000_000_000), signer)
    expect(ticket.ok && (await verifyTicket(ticket.value, signer, () => 1_800_000_000_000)).ok).toBe(true)
  })

  test('safeEqual compares text', async () => {
    expect(await safeEqual('abc', 'abc')).toBe(true)
    expect(await safeEqual('abc', 'abd')).toBe(false)
    expect(await safeEqual('abc', 'abcd')).toBe(false)
    expect(await safeEqual('', 'a')).toBe(false)
  })
})
