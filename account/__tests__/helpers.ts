import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serializeSignedCookie } from 'better-call'
import { loadConfig, type ServiceConfig } from '../config'
import type { LogFields } from '../logger'
import { startAccountServer, type AccountDeps, type RunningAccountServer } from '../server'

/**
 * Shared helpers of the account tests: a temp data dir per server, an
 * ephemeral port, no network and no Google credentials. Sessions are minted
 * through Better Auth's internal adapter (the dev route is tested separately).
 */

export const ORIGIN = 'https://lexcraft.test'
export const TICKET_SECRET = 'ticket-secret-0123456789abcdef0123456789'
export const INTERNAL_TOKEN = 'internal-token-0123456789abcdef0123456789'
export const AUTH_SECRET = 'auth-secret-9f8e7d6c5b4a39281706f5e4d3c2b1a0'

const dirs: string[] = []
const servers: RunningAccountServer[] = []

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lexcraft-account-'))
  dirs.push(dir)
  return dir
}

export function testConfig(overrides: Partial<ServiceConfig> = {}): ServiceConfig {
  return {
    ...loadConfig({ BETTER_AUTH_SECRET: AUTH_SECRET, BETTER_AUTH_URL: ORIGIN, ALLOWED_ORIGINS: ORIGIN }),
    port: 0,
    hostname: '127.0.0.1',
    ticketSecret: TICKET_SECRET,
    internalToken: INTERNAL_TOKEN,
    dataDir: tempDir(),
    ...overrides,
  }
}

export interface Logs {
  readonly lines: string[]
  readonly logger: (event: string, fields?: LogFields) => void
}

export function captureLogs(): Logs {
  const lines: string[] = []
  return { lines, logger: (event, fields = {}) => void lines.push(JSON.stringify({ event, ...fields })) }
}

export async function boot(overrides: Partial<ServiceConfig> = {}, deps: AccountDeps = {}): Promise<RunningAccountServer> {
  const server = await startAccountServer(testConfig(overrides), { logger: () => {}, ...deps })
  servers.push(server)
  return server
}

/** Same data dir and config as `server` (a restart). Stops the old one first. */
export async function restart(server: RunningAccountServer, config: ServiceConfig, deps: AccountDeps = {}): Promise<RunningAccountServer> {
  await server.stop()
  servers.splice(servers.indexOf(server), 1)
  const next = await startAccountServer(config, { logger: () => {}, ...deps })
  servers.push(next)
  return next
}

export async function cleanup(): Promise<void> {
  for (const server of servers.splice(0)) await server.stop().catch(() => {})
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
}

interface InternalContext {
  internalAdapter: {
    createUser(user: Record<string, unknown>, source?: unknown): Promise<{ id: string }>
    createSession(userId: string): Promise<{ token: string }>
  }
  authCookies: { sessionToken: { name: string } }
  secret: string
}

export interface MintedSession {
  readonly userId: string
  /** Value for the `Cookie` request header. */
  readonly cookie: string
}

/** A user plus a real signed session cookie, without Google or the dev route. */
export async function mintSession(server: RunningAccountServer, name = 'Hoa Mai', givenName: string | null = name): Promise<MintedSession> {
  const ctx = (await server.auth.context()) as InternalContext
  const user = await ctx.internalAdapter.createUser(
    { name, givenName, email: `${crypto.randomUUID()}@example.test`, emailVerified: true },
    undefined,
  )
  const session = await ctx.internalAdapter.createSession(user.id)
  const signed = await serializeSignedCookie(ctx.authCookies.sessionToken.name, session.token, ctx.secret)
  return { userId: user.id, cookie: (signed.split(';')[0] as string).trim() }
}

export interface CallOptions {
  readonly method?: string
  readonly cookie?: string
  readonly origin?: string
  readonly body?: unknown
  readonly headers?: Record<string, string>
}

export async function call(server: RunningAccountServer, path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers }
  if (options.cookie) headers.cookie = options.cookie
  if (options.origin) headers.origin = options.origin
  let body: string | undefined
  if (options.body !== undefined) {
    body = JSON.stringify(options.body)
    headers['content-type'] = 'application/json'
  }
  return fetch(`${server.url}${path}`, { method: options.method ?? 'GET', headers, body })
}
