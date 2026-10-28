import { errorResponse, json } from '../http'
import { requireUser, type Route } from './types'

/**
 * `DELETE /api/account/me`: deletes the signed-in user (plan 4.1, Q15). The
 * erase registry runs first (Better Auth's `beforeDelete`), then Better Auth
 * removes the user, sessions and linked accounts; the profile goes with the
 * user (and its eraser). The response clears the session cookie.
 */
export const meRoutes: readonly Route[] = [
  {
    method: 'DELETE',
    path: '/api/account/me',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      const { ctx } = args
      let result: Response
      try {
        result = await ctx.auth.deleteSelf(args.req.headers)
      } catch {
        ctx.logger('account.delete.failed', {})
        return errorResponse('internal', 'Account could not be deleted', 500)
      }
      if (!result.ok) {
        ctx.logger('account.delete.failed', { status: result.status })
        return errorResponse('internal', 'Account could not be deleted', 500)
      }
      ctx.logger('account.deleted', {})
      const headers: Record<string, string> = {}
      const cookies = result.headers.getSetCookie()
      const response = json({ deleted: true }, 200, headers)
      for (const cookie of cookies) response.headers.append('set-cookie', cookie)
      return response
    },
  },
]
