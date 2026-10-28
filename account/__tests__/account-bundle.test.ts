import { afterEach, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { AUTH_SECRET, cleanup, tempDir } from './helpers'

/**
 * The production artifact (plan A1 acceptance): `bun build account/main.ts
 * --target=bun` must produce one file that starts with no `node_modules` and
 * answers `/api/account/healthz` and `/api/auth/ok`. The image copies only
 * this file, so a Better Auth bundling regression would break the deploy.
 */

afterEach(cleanup)

const ROOT = join(import.meta.dir, '..', '..')

describe('bundle', () => {
  test('bun build produces a bundle that starts and answers healthz and /api/auth/ok', async () => {
    const out = join(tempDir(), 'main.js')
    const build = Bun.spawn(['bun', 'build', 'account/main.ts', '--target=bun', `--outfile=${out}`], {
      cwd: ROOT,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(await build.exited).toBe(0)

    // Run it from a folder with no node_modules above it, like the container.
    const run = tempDir()
    const child = Bun.spawn(['bun', out], {
      cwd: run,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        PATH: process.env.PATH ?? '',
        PORT: '0',
        HOST: '127.0.0.1',
        DATA_DIR: join(run, 'data'),
        BETTER_AUTH_SECRET: AUTH_SECRET,
      },
    })
    try {
      const url = await readStartedUrl(child.stdout)
      const health = await fetch(`${url}/api/account/healthz`)
      expect(health.status).toBe(200)
      expect(await health.text()).toBe('ok')
      const ok = await fetch(`${url}/api/auth/ok`)
      expect(ok.status).toBe(200)
      expect(await ok.json()).toEqual({ ok: true })
    } finally {
      child.kill()
      await child.exited
    }
  }, 60_000)
})

/** Reads stdout until the `server.started` line and returns its URL. */
async function readStartedUrl(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    for (const line of buffer.split('\n')) {
      if (!line.includes('"server.started"')) continue
      reader.releaseLock()
      return (JSON.parse(line) as { url: string }).url
    }
  }
  throw new Error(`The bundle did not start: ${buffer.slice(0, 500)}`)
}
