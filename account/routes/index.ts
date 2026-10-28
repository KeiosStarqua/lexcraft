import type { ServiceConfig } from '../config'
import { avatarRoutes } from './avatar'
import { configRoutes } from './config'
import { devRoutes } from './dev'
import { healthRoutes } from './health'
import { matchesRoutes } from './matches'
import { meRoutes } from './me'
import { profileRoutes } from './profile'
import { ticketRoutes } from './ticket'
import type { Route } from './types'

/**
 * The route registry (plan 5.1). Feature units fill in the stub modules
 * (`matches`: F2, `avatar`: V1) and never edit this list. The dev session
 * route exists only when `config.dev`.
 */
export function buildRoutes(config: Pick<ServiceConfig, 'dev'>): readonly Route[] {
  return [
    ...healthRoutes,
    ...configRoutes,
    ...profileRoutes,
    ...ticketRoutes,
    ...meRoutes,
    ...matchesRoutes,
    ...avatarRoutes,
    ...(config.dev ? devRoutes : []),
  ]
}

interface CompiledRoute {
  readonly route: Route
  readonly pattern: RegExp
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** `/a/:id.webp` -> `^/a/(?<id>[^/.]+)\.webp$`. */
function compile(route: Route): CompiledRoute {
  const source = route.path
    .split(/(:[A-Za-z]+)/)
    .map((part) => (part.startsWith(':') ? `(?<${part.slice(1)}>[^/.]+)` : escapeRegExp(part)))
    .join('')
  return { route, pattern: new RegExp(`^${source}$`) }
}

export type Match =
  | { readonly kind: 'found'; readonly route: Route; readonly params: Record<string, string> }
  | { readonly kind: 'method'; readonly allow: string[] }
  | { readonly kind: 'none' }

export function createRouter(routes: readonly Route[]): (method: string, pathname: string) => Match {
  const compiled = routes.map(compile)
  return (method, pathname) => {
    const allow: string[] = []
    for (const { route, pattern } of compiled) {
      const found = pattern.exec(pathname)
      if (!found) continue
      if (route.method === method || (method === 'HEAD' && route.method === 'GET')) {
        return { kind: 'found', route, params: { ...found.groups } }
      }
      allow.push(route.method)
    }
    return allow.length > 0 ? { kind: 'method', allow } : { kind: 'none' }
  }
}
