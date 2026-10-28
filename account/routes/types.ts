import type { Database } from 'bun:sqlite'
import type { TicketSigner } from '@/core'
import type { AuthFacade, SessionUser } from '../auth'
import type { AvatarService } from '../avatar'
import type { ServiceConfig } from '../config'
import type { Logger } from '../logger'
import type { MatchStore } from '../matches'
import type { ProfileStore } from '../profile-store'
import { unauthorized } from '../http'

/** What every route handler may use. Built once by `server.ts`. */
export interface RouteContext {
  readonly config: ServiceConfig
  readonly db: Database
  readonly auth: AuthFacade
  readonly profiles: ProfileStore
  /** `null` when `ACCOUNT_TICKET_SECRET` is not set. */
  readonly signer: TicketSigner | null
  readonly now: () => number
  readonly logger: Logger
  readonly avatars: AvatarService
  readonly matches: MatchStore
  /** `true` when a provider is configured; stock avatars never depend on it. */
  readonly avatarGeneration: () => boolean
}

export interface RouteArgs {
  readonly req: Request
  readonly url: URL
  readonly ctx: RouteContext
  /** Path parameters (`:id`, `:jobId`). */
  readonly params: Readonly<Record<string, string>>
}

/**
 * One HTTP route. `path` is exact, or has `:name` segments (`:id.webp` is a
 * name followed by a literal suffix). Registered in `routes/index.ts`.
 */
export interface Route {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  readonly path: string
  handle(args: RouteArgs): Response | Promise<Response>
}

/** The signed-in user, or the `401` response to return. */
export async function requireUser(args: RouteArgs): Promise<SessionUser | Response> {
  const user = await args.ctx.auth.session(args.req.headers)
  return user ?? unauthorized()
}

/** The profile of a user, created on first use (the sign-in hook normally did it already). */
export function profileOf(ctx: RouteContext, user: SessionUser) {
  return ctx.profiles.get(user.userId) ?? ctx.profiles.ensure(user.userId, user.givenName)
}
