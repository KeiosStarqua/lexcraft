import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SCRIPT = join(import.meta.dir, 'account-secrets.sh')

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'account-secrets-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const run = (...extra: string[]) => {
  const p = Bun.spawnSync(['bash', SCRIPT, '--local', dir, ...extra], { stdin: null })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}
const acc = () => join(dir, 'lexcraft-account.env')
const rooms = () => join(dir, 'lexcraft-rooms.env')
const parse = (file: string): Record<string, string> =>
  Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  )

describe('scripts/account-secrets.sh', () => {
  test('creates both files with generated secrets, shared keys equal, mode 600', () => {
    const r = run()
    expect(r.code).toBe(0)
    const a = parse(acc())
    const o = parse(rooms())
    for (const k of ['BETTER_AUTH_SECRET', 'ACCOUNT_TICKET_SECRET', 'ACCOUNT_INTERNAL_TOKEN']) expect(a[k]).toMatch(/^[0-9a-f]{64}$/)
    expect(o.ACCOUNT_TICKET_SECRET).toBe(a.ACCOUNT_TICKET_SECRET)
    expect(o.ACCOUNT_INTERNAL_TOKEN).toBe(a.ACCOUNT_INTERNAL_TOKEN)
    expect(Object.keys(o).sort()).toEqual(['ACCOUNT_INTERNAL_TOKEN', 'ACCOUNT_TICKET_SECRET'])
    expect(a.GOOGLE_CLIENT_ID).toBe('')
    expect(a.GOOGLE_CLIENT_SECRET).toBe('')
    expect(a.GEMINI_API_KEY).toBe('')
    expect((statSync(acc()).mode & 0o777).toString(8)).toBe('600')
    expect((statSync(rooms()).mode & 0o777).toString(8)).toBe('600')
    expect(r.out).toContain('GOOGLE_CLIENT_ID')
  })

  test('never prints a secret value', () => {
    const r = run()
    const all = { ...parse(acc()), ...parse(rooms()) }
    for (const v of Object.values(all)) if (v) expect(r.out + r.err).not.toContain(v)
    const again = run('--check')
    for (const v of Object.values(all)) if (v) expect(again.out + again.err).not.toContain(v)
  })

  test('a second run changes nothing', () => {
    run()
    const before = [readFileSync(acc(), 'utf8'), readFileSync(rooms(), 'utf8')]
    const r = run()
    expect(r.code).toBe(0)
    expect(r.out).toContain('nothing to change')
    expect([readFileSync(acc(), 'utf8'), readFileSync(rooms(), 'utf8')]).toEqual(before)
  })

  test('keeps pasted values and existing secrets', () => {
    writeFileSync(acc(), 'GOOGLE_CLIENT_ID=abc\nBETTER_AUTH_SECRET=keepme\nGEMINI_API_KEY=\n')
    chmodSync(acc(), 0o644)
    run()
    const a = parse(acc())
    expect(a.GOOGLE_CLIENT_ID).toBe('abc')
    expect(a.BETTER_AUTH_SECRET).toBe('keepme')
    expect(a.GEMINI_API_KEY).toBe('')
    expect(readFileSync(acc(), 'utf8').match(/^GEMINI_API_KEY=/gm)?.length).toBe(1)
    expect((statSync(acc()).mode & 0o777).toString(8)).toBe('600')
  })

  test('an existing account secret is copied into a new rooms file', () => {
    writeFileSync(acc(), 'ACCOUNT_TICKET_SECRET=shared-one\nACCOUNT_INTERNAL_TOKEN=shared-two\n')
    run()
    const o = parse(rooms())
    expect(o.ACCOUNT_TICKET_SECRET).toBe('shared-one')
    expect(o.ACCOUNT_INTERNAL_TOKEN).toBe('shared-two')
  })

  test('refuses to touch a shared key that differs between the files', () => {
    writeFileSync(acc(), 'ACCOUNT_TICKET_SECRET=one\n')
    writeFileSync(rooms(), 'ACCOUNT_TICKET_SECRET=two\n')
    const r = run()
    expect(r.code).toBe(1)
    expect(r.err).toContain('MISMATCH')
    expect(parse(acc()).ACCOUNT_TICKET_SECRET).toBe('one')
    expect(parse(rooms()).ACCOUNT_TICKET_SECRET).toBe('two')
  })

  test('--check writes nothing', () => {
    const r = run('--check')
    expect(r.code).toBe(0)
    expect(r.out).toContain('missing')
    expect(existsSync(acc())).toBe(false)
  })
})
