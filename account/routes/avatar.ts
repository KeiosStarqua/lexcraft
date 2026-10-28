import { notImplemented } from '../http'
import type { Route } from './types'

/** Avatar service (plan V1 fills these in). Stubs answer `501`. */
export const avatarRoutes: readonly Route[] = [
  { method: 'POST', path: '/api/account/avatar', handle: notImplemented },
  { method: 'GET', path: '/api/account/avatar/jobs/:jobId', handle: notImplemented },
  { method: 'GET', path: '/api/account/avatar/:id.webp', handle: notImplemented },
  { method: 'DELETE', path: '/api/account/avatar/:id', handle: notImplemented },
  { method: 'PUT', path: '/api/account/profile/avatar', handle: notImplemented },
]
