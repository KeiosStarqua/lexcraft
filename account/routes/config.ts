import type { AccountConfig as AccountConfigBody } from '@/core'
import { googleEnabled } from '../config'
import { json } from '../http'
import type { Route } from './types'

/** `GET /api/account/config`: what the UI may offer. Never secrets. */
export const configRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/account/config',
    handle({ ctx }) {
      const body: AccountConfigBody = { google: googleEnabled(ctx.config), avatarGeneration: ctx.avatarGeneration() }
      return json(body)
    },
  },
]
