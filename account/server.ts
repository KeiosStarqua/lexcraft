import type { Database } from 'bun:sqlite'
import { join } from 'node:path'
import { ACCOUNT_INTERNAL_PREFIX, type TicketSigner } from '@/core'
import { createAvatarService, type AvatarService } from './avatar'
import { selectStylizer, type AvatarOverrides } from './avatar/provider'
import { CLIENT_IP_HEADER, createAuth, type AuthFacade } from './auth'
import { assertDevSafe, type ServiceConfig } from './config'
import { createHmacSigner, safeEqual } from './crypto'
import { BACKUP_DIR, DB_FILE, createSnapshotter, newestSnapshotAge, openDatabase, runMigrations, type Snapshotter } from './db'
import { ERASERS, createEraseRegistry, type UserEraser } from './erase'
import { createOriginPolicy, errorResponse, isWriteMethod, methodNotAllowed, notFound, unauthorized } from './http'
import { createConsoleLogger, type Logger } from './logger'
import { createMatchStore, type MatchStore } from './matches'
import { MIGRATIONS, type Migration } from './migrations'
import { createProfileStore, type ProfileStore } from './profile-store'
import { buildRoutes, createRouter } from './routes'
import type { RouteContext } from './routes/types'

/**
 * Composition root of the account service: Better Auth + SQLite + the route
 * registry behind `Bun.serve`. Tests start it on an ephemeral port with a
 * temp data dir and injected clock / logger; `main.ts` starts it from the
 * environment.
 *
 * Request order: Better Auth (`/api/auth/*`) -> bearer gate for
 * `/api/account/internal/*` (before routing, so even unknown internal paths
 * need the token) -> `Origin` policy for writes -> the route table.
 */

export const SNAPSHOT_INTERVAL_MS = 24 * 60 * 60 * 1000

export interface AccountDeps {
  /** Defaults to `<dataDir>/account.db`. An injected one is not closed by `stop()`. */
  readonly db?: Database
  readonly now?: () => number
  readonly logger?: Logger
  /** Random text for dev-session e-mail addresses. Defaults to the CSPRNG. */
  readonly random?: () => string
  /** Appended to the built-in `ERASERS` (tests). */
  readonly erasers?: readonly UserEraser[]
  /** Appended to `MIGRATIONS` (tests). */
  readonly migrations?: readonly Migration[]
  /** Snapshot period; defaults to one day. */
  readonly snapshotIntervalMs?: number
  /** Avatar service overrides (tests): stylizer, fetch, timeouts. See `avatar/provider.ts`. */
  readonly avatar?: AvatarOverrides
}

export interface RunningAccountServer {
  readonly port: number
  readonly url: string
  readonly db: Database
  readonly auth: AuthFacade
  readonly profiles: ProfileStore
  readonly avatars: AvatarService
  readonly matches: MatchStore
  readonly snapshots: Snapshotter
  stop(): Promise<void>
}

const randomText = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return Buffer.from(bytes).toString('base64url')
}

/** Behind Caddy + Cloudflare only `CF-Connecting-IP` names the client; without it use the socket address. */
function withClientIp(req: Request, ip: string | undefined): Request {
  if (req.headers.has(CLIENT_IP_HEADER) || !ip) return req
  const headers = new Headers(req.headers)
  headers.set(CLIENT_IP_HEADER, ip)
  return new Request(req, { headers })
}

function bearerOf(req: Request): string | null {
  const header = req.headers.get('authorization') ?? ''
  const match = /^Bearer (\S+)$/.exec(header)
  return match ? (match[1] as string) : null
}

export async function startAccountServer(config: ServiceConfig, deps: AccountDeps = {}): Promise<RunningAccountServer> {
  assertDevSafe(config)
  const now = deps.now ?? Date.now
  const logger = deps.logger ?? createConsoleLogger(now)
  const ownsDb = deps.db === undefined
  const db = deps.db ?? openDatabase(join(config.dataDir, DB_FILE))

  const profiles = createProfileStore(db, now)
  const erase = createEraseRegistry([...ERASERS, ...(deps.erasers ?? [])], { db, now }, logger)
  let auth: AuthFacade
  let avatars: AvatarService
  try {
    // Better Auth's tables first (inside createAuth); our own migrations reference its `user` table.
    auth = await createAuth({ db, config, logger, profiles, erase, random: deps.random ?? randomText })
    const applied = runMigrations(db, [...MIGRATIONS, ...(deps.migrations ?? [])])
    if (applied.length > 0) logger('db.migrated', { applied: applied.length })
    const avatarOverrides = deps.avatar ?? {}
    avatars = await createAvatarService({
      db,
      now,
      logger,
      secret: config.betterAuthSecret,
      dailyCap: config.avatarDailyCap,
      stylizer: selectStylizer(config, avatarOverrides, logger),
      timeoutMs: avatarOverrides.timeoutMs,
      sweepIntervalMs: avatarOverrides.sweepIntervalMs,
      stuckAfterMs: avatarOverrides.stuckAfterMs,
      randomBytes: avatarOverrides.randomBytes,
    })
  } catch (error) {
    if (ownsDb) db.close()
    throw error
  }

  const matches = createMatchStore(db, now)
  const signer: TicketSigner | null = config.ticketSecret ? await createHmacSigner(config.ticketSecret) : null
  if (!signer) logger('config.ticket-secret-missing', {})
  const ctx: RouteContext = {
    config,
    db,
    auth,
    profiles,
    signer,
    now,
    logger,
    avatars,
    matches,
    avatarGeneration: () => avatars.enabled,
  }
  const match = createRouter(buildRoutes(config))
  const origins = createOriginPolicy(config.allowedOrigins, config.dev)

  const snapshots = createSnapshotter(db, join(config.dataDir, BACKUP_DIR), now)
  const snapshot = (): void => {
    try {
      snapshots.run()
      logger('snapshot.ok', { kept: snapshots.list().length })
    } catch (error) {
      logger('snapshot.failed', { reason: error instanceof Error ? error.name : 'error' })
    }
  }
  const age = newestSnapshotAge(snapshots, now())
  if (age === null || age > SNAPSHOT_INTERVAL_MS) snapshot()
  const snapshotTimer = setInterval(snapshot, deps.snapshotIntervalMs ?? SNAPSHOT_INTERVAL_MS)
  snapshotTimer.unref?.()

  const server = Bun.serve({
    port: config.port,
    hostname: config.hostname,
    async fetch(req, srv) {
      const url = new URL(req.url)
      try {
        if (url.pathname === '/api/auth' || url.pathname.startsWith('/api/auth/')) {
          return await auth.handle(withClientIp(req, srv.requestIP(req)?.address))
        }
        if (!url.pathname.startsWith('/api/account/')) return notFound()

        if (url.pathname.startsWith(ACCOUNT_INTERNAL_PREFIX)) {
          const token = bearerOf(req)
          if (!config.internalToken || !token || !(await safeEqual(token, config.internalToken))) return unauthorized()
        } else if (isWriteMethod(req.method) && !origins.allowsWrite(req.headers.get('origin'))) {
          return errorResponse('forbidden', 'Origin not allowed', 403)
        }

        const found = match(req.method, url.pathname)
        if (found.kind === 'none') return notFound()
        if (found.kind === 'method') return methodNotAllowed(found.allow)
        return await found.route.handle({ req: withClientIp(req, srv.requestIP(req)?.address), url, ctx, params: found.params })
      } catch (error) {
        logger('http.error', { path: url.pathname.startsWith('/api/auth') ? '/api/auth' : '/api/account', reason: error instanceof Error ? error.name : 'error' })
        return errorResponse('internal', 'Something went wrong', 500)
      }
    },
  })

  const port = server.port ?? config.port
  return {
    port,
    url: `http://${server.hostname}:${port}`,
    db,
    auth,
    profiles,
    avatars,
    matches,
    snapshots,
    async stop() {
      clearInterval(snapshotTimer)
      avatars.stop()
      await server.stop(true)
      if (ownsDb) db.close()
    },
  }
}
