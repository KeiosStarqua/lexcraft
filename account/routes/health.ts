import { errorResponse } from '../http'
import type { Route } from './types'

/** `GET /api/account/healthz` -> `ok` when the database answers. */
export const healthRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/account/healthz',
    handle({ ctx }) {
      try {
        ctx.db.query('SELECT 1').get()
      } catch {
        return errorResponse('unavailable', 'Database is not available', 503)
      }
      return new Response('ok', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
    },
  },
]
