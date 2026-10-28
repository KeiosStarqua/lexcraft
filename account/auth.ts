import type { Database } from 'bun:sqlite'
import { betterAuth, type BetterAuthOptions, type BetterAuthPlugin } from 'better-auth'
import { createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { getMigrations } from 'better-auth/db/migration'
import { z } from 'zod'
import { googleEnabled, SESSION_REFRESH_SEC, SESSION_TTL_SEC, type ServiceConfig } from './config'
import type { EraseRegistry } from './erase'
import { redactMessage, type Logger } from './logger'
import type { ProfileStore } from './profile-store'

/**
 * Better Auth wiring (plan 3.1, 3.4, 3.6) behind a small facade, so routes
 * never see Better Auth types and the pinned version can change in one file.
 *
 * - Storage: the shared `bun:sqlite` connection; Better Auth's tables come
 *   from `getMigrations` when `createAuth` runs, before Better Auth starts.
 * - Sign-in: Google only, only when both credentials are set. No e-mail and
 *   password. Sessions last 90 days and refresh daily.
 * - `freshAge: 0`: deleting an account needs a valid session, not a recent
 *   sign-in (a Google-only user has no password to re-enter).
 * - `trustedOrigins` = `ALLOWED_ORIGINS`; rate limiting keys on the
 *   Cloudflare client IP header (the server adds it from the socket when the
 *   request did not come through Cloudflare).
 * - Account deletion (`user.deleteUser`): the erase registry runs in
 *   `beforeDelete`, so both `DELETE /api/account/me` and Better Auth's own
 *   `/api/auth/delete-user` anonymise per-feature data first.
 */

export const CLIENT_IP_HEADER = 'cf-connecting-ip'

export interface SessionUser {
  readonly userId: string
  readonly name: string
  readonly givenName: string | null
}

export interface DevSession {
  readonly userId: string
  /** Carries `Set-Cookie` with the signed session cookie. */
  readonly headers: Headers
}

export interface AuthFacade {
  /** Better Auth's HTTP handler (`/api/auth/*`). */
  handle(req: Request): Promise<Response>
  /** The signed-in user of a request's cookies, or `null`. */
  session(headers: Headers): Promise<SessionUser | null>
  /** Deletes the signed-in user (erasers first); returns Better Auth's response with the cleared cookie. */
  deleteSelf(headers: Headers): Promise<Response>
  /** Dev only (`LEXCRAFT_DEV=1`); `null` otherwise. */
  devSession: ((name: string) => Promise<DevSession>) | null
  /** Escape hatch for tests (internal adapter, cookie names). */
  context(): Promise<unknown>
}

export interface AuthDeps {
  readonly db: Database
  readonly config: ServiceConfig
  readonly logger: Logger
  readonly profiles: ProfileStore
  readonly erase: EraseRegistry
  readonly random: () => string
}

const devSessionPlugin = (random: () => string): BetterAuthPlugin => ({
  id: 'lexcraft-dev-session',
  endpoints: {
    devSession: createAuthEndpoint.serverOnly({ method: 'POST', body: z.object({ name: z.string().min(1).max(100) }) }, async (ctx) => {
      const name = ctx.body.name
      const user = await ctx.context.internalAdapter.createUser({
        name,
        givenName: name,
        email: `dev-${random()}@dev.invalid`,
        emailVerified: true,
      } as never,
      // The source only matters to `validateUserInfo`, which this service does not use.
      undefined as never)
      const session = await ctx.context.internalAdapter.createSession(user.id)
      await setSessionCookie(ctx, { session, user })
      return ctx.json({ userId: user.id })
    }),
  },
})

export async function createAuth(deps: AuthDeps): Promise<AuthFacade> {
  const { db, config, logger, profiles, erase } = deps
  const trusted = [...config.allowedOrigins]
  if (config.dev) trusted.push('http://localhost:3000')

  const options = {
    appName: 'Lexcraft',
    baseURL: config.betterAuthUrl,
    secret: config.betterAuthSecret,
    database: db,
    trustedOrigins: trusted,
    emailAndPassword: { enabled: false },
    socialProviders: googleEnabled(config)
      ? {
          google: {
            clientId: config.googleClientId as string,
            clientSecret: config.googleClientSecret as string,
            prompt: 'select_account' as const,
            mapProfileToUser: (profile: { given_name?: string }) => ({ givenName: profile.given_name ?? null }),
          },
        }
      : {},
    session: { expiresIn: SESSION_TTL_SEC, updateAge: SESSION_REFRESH_SEC, freshAge: 0 },
    user: {
      additionalFields: { givenName: { type: 'string' as const, required: false, input: false } },
      deleteUser: {
        enabled: true,
        beforeDelete: async (user: { id: string }) => {
          await erase.run(user.id)
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user: { id: string; givenName?: unknown }) => {
            try {
              profiles.ensure(user.id, typeof user.givenName === 'string' ? user.givenName : null)
            } catch (error) {
              // `GET /profile` creates the row lazily, so a failure here is recoverable.
              logger('account.profile.create-failed', { reason: error instanceof Error ? error.name : 'error' })
            }
          },
        },
      },
    },
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    rateLimit: { enabled: true, window: 60, max: 100 },
    telemetry: { enabled: false },
    logger: {
      level: 'warn' as const,
      log: (level: string, message: string) => logger('auth.log', { level, message: redactMessage(message) }),
    },
    plugins: config.dev ? [devSessionPlugin(deps.random)] : [],
  } satisfies BetterAuthOptions

  // Tables first: Better Auth checks the schema when it is created and would log a false mismatch on a fresh file.
  const { runMigrations } = await getMigrations(options)
  await runMigrations()
  const auth = betterAuth(options)
  // The dev plugin is only present in dev, so its endpoint is reached dynamically.
  const api = auth.api as unknown as {
    getSession(input: { headers: Headers }): Promise<{ user: { id: string; name: string; givenName?: unknown } } | null>
    deleteUser(input: { headers: Headers; body: Record<string, never>; asResponse: true }): Promise<Response>
    devSession?(input: { body: { name: string }; returnHeaders: true }): Promise<{ headers: Headers; response: { userId: string } }>
  }

  return {
    handle: (req) => auth.handler(req),
    async session(headers) {
      const found = await api.getSession({ headers })
      if (!found) return null
      return {
        userId: found.user.id,
        name: found.user.name,
        givenName: typeof found.user.givenName === 'string' ? found.user.givenName : null,
      }
    },
    deleteSelf: (headers) => api.deleteUser({ headers, body: {}, asResponse: true }),
    devSession: config.dev
      ? async (name) => {
          const result = await (api.devSession as NonNullable<typeof api.devSession>)({ body: { name }, returnHeaders: true })
          return { userId: result.response.userId, headers: result.headers }
        }
      : null,
    context: () => auth.$context,
  }
}
