import { errorResponse, json, readJson } from '../http'
import { profileOf, type Route } from './types'

/**
 * `POST /api/account/dev/session {name}`: creates a user and a real Better
 * Auth session cookie without Google (plan 3.6). Registered only when the
 * process runs with `LEXCRAFT_DEV=1` (which `loadConfig` allows only on a
 * loopback URL and host); a test pins both.
 */
export const devRoutes: readonly Route[] = [
  {
    method: 'POST',
    path: '/api/account/dev/session',
    async handle(args) {
      const { ctx } = args
      if (!ctx.auth.devSession) return errorResponse('not-found', 'Not found', 404)
      const body = await readJson(args.req)
      if (!body.ok) return body.response
      const name = typeof (body.value as { name?: unknown }).name === 'string' ? (body.value as { name: string }).name.trim() : ''
      if (name === '' || name.length > 100) return errorResponse('bad-request', 'name must be 1 to 100 characters', 400)
      const session = await ctx.auth.devSession(name)
      const user = { userId: session.userId, name, givenName: name }
      const response = json(profileOf(ctx, user))
      for (const cookie of session.headers.getSetCookie()) response.headers.append('set-cookie', cookie)
      return response
    },
  },
]
