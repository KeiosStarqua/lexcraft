import { MAX_HISTORY_PAGE, parseMatchRecordInput, type AccountResponse } from '@/core'
import { errorResponse, json, readJson } from '../http'
import { requireUser, type Route } from './types'

/**
 * Match records (plan F2): the idempotent internal upsert from the rooms
 * server and the signed-in user's own history. The bearer check on the
 * internal path happens before routing (`server.ts`). Nothing here reads or
 * writes anything about whether an agreement was kept.
 */

const positiveInt = (text: string): number | null => (/^[1-9]\d{0,15}$/.test(text) ? Number(text) : null)

export const matchesRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/account/matches',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      const rawBefore = args.url.searchParams.get('before')
      const rawLimit = args.url.searchParams.get('limit')
      const before = rawBefore === null ? undefined : positiveInt(rawBefore)
      const limit = rawLimit === null ? MAX_HISTORY_PAGE : positiveInt(rawLimit)
      if (before === null || limit === null || limit > MAX_HISTORY_PAGE) {
        return errorResponse('bad-request', `before is an epoch time and limit is 1 to ${MAX_HISTORY_PAGE}`, 400)
      }
      const page: AccountResponse<'GET /api/account/matches'> = args.ctx.matches.history(user.userId, { before, limit })
      return json(page)
    },
  },
  {
    method: 'POST',
    path: '/api/account/internal/matches',
    async handle(args) {
      const body = await readJson(args.req)
      if (!body.ok) return body.response
      const record = parseMatchRecordInput(body.value)
      if (!record.ok) {
        args.ctx.logger('account.match.refused', {})
        return errorResponse('bad-request', record.error, 400)
      }
      const status = args.ctx.matches.record(record.value)
      args.ctx.logger('account.match.recorded', {
        status,
        reason: record.value.reason,
        mode: record.value.rewardMode,
        seats: record.value.players.length,
      })
      const response: AccountResponse<'POST /api/account/internal/matches'> = { status }
      return json(response)
    },
  },
]
