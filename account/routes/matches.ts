import { notImplemented } from '../http'
import type { Route } from './types'

/**
 * Match records (plan F2 fills these in): own history and the idempotent
 * internal upsert from the rooms server. Stubs answer `501`; the bearer
 * check on the internal path happens before routing (`server.ts`).
 */
export const matchesRoutes: readonly Route[] = [
  { method: 'GET', path: '/api/account/matches', handle: notImplemented },
  { method: 'POST', path: '/api/account/internal/matches', handle: notImplemented },
]
