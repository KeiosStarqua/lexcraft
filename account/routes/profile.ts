import { parseProfileUpdate } from '@/core'
import { errorResponse, json, readJson } from '../http'
import { profileOf, requireUser, type Route } from './types'

/** `GET|PUT /api/account/profile`. `PUT` sanitises the nickname and only ever sets the age affirmation. */
export const profileRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/account/profile',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      return json(profileOf(args.ctx, user))
    },
  },
  {
    method: 'PUT',
    path: '/api/account/profile',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      const body = await readJson(args.req)
      if (!body.ok) return body.response
      const update = parseProfileUpdate(body.value)
      if (!update.ok) return errorResponse('bad-request', update.error, 400)
      profileOf(args.ctx, user)
      const profile = args.ctx.profiles.update(user.userId, update.value)
      return profile ? json(profile) : errorResponse('not-found', 'Profile not found', 404)
    },
  },
]
