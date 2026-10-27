import { DEFAULT_VENUE, VENUE_PATTERN, isRoomCode, type RoomError } from '@/core'
import type { CreateOutcome, RoomsService } from './rooms-service'

/**
 * Plain HTTP routes of the rooms API (plan 4.2): healthz, open-room list,
 * create. The WebSocket route lives in `transport/ws.ts`. Same-origin JSON, so
 * there are no CORS headers.
 */

const MAX_BODY_BYTES = 4096

const jsonHeaders = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extra } })
}

export function errorResponse(error: RoomError, status: number, extra: Record<string, string> = {}): Response {
  return json({ error: { code: error.code, message: error.message } }, status, extra)
}

export const notFound = (): Response =>
  errorResponse({ code: 'room-not-found', message: 'Not found' }, 404)

const methodNotAllowed = (allow: string): Response =>
  errorResponse({ code: 'invalid-message', message: 'Method not allowed' }, 405, { allow })

/** Exact-match `Origin` allow-list. */
export interface OriginPolicy {
  /** Browser WebSockets always send `Origin`, so a missing one is refused. */
  allowsUpgrade(origin: string | null): boolean
  /** Cross-origin browser POSTs are refused; a request without `Origin` (curl) passes. */
  allowsPost(origin: string | null): boolean
}

const trimSlash = (origin: string): string => origin.trim().replace(/\/+$/, '')

/**
 * `allowed` is the configured site origin(s). In dev mode `http://localhost:3000`
 * is added, and any `http://host:3000` so a phone on the LAN can reach the Vite
 * dev server (the server is bound to 127.0.0.1 then, so nothing is exposed).
 */
export function createOriginPolicy(allowed: readonly string[], dev: boolean): OriginPolicy {
  const exact = new Set(allowed.map(trimSlash).filter((origin) => origin !== ''))
  if (dev) exact.add('http://localhost:3000')
  const allows = (origin: string): boolean =>
    exact.has(origin) || (dev && /^http:\/\/[^/\s]+:3000$/.test(origin))
  return {
    allowsUpgrade: (origin) => origin !== null && allows(origin),
    allowsPost: (origin) => origin === null || allows(origin),
  }
}

function createStatus(outcome: Extract<CreateOutcome, { ok: false }>): number {
  switch (outcome.kind) {
    case 'rate-limited':
      return 429
    case 'busy':
      return 503
    case 'invalid':
      return 400
  }
}

export interface ApiOptions {
  readonly service: RoomsService
  readonly origins: OriginPolicy
}

/**
 * Handles `/api/healthz` and `/api/rooms`. Returns `null` for any other path
 * so the caller can try the WebSocket route or answer 404.
 */
export async function handleApi(req: Request, clientKey: string, options: ApiOptions): Promise<Response | null> {
  const url = new URL(req.url)

  if (url.pathname === '/api/healthz') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed('GET, HEAD')
    return new Response(req.method === 'HEAD' ? null : 'ok', {
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  if (url.pathname === '/api/rooms') {
    if (req.method === 'GET') {
      const venue = url.searchParams.get('venue') ?? DEFAULT_VENUE
      if (!VENUE_PATTERN.test(venue)) {
        return errorResponse({ code: 'invalid-message', message: 'Venue label is not valid' }, 400)
      }
      return json(options.service.list(venue, url.searchParams.get('table')))
    }
    if (req.method === 'POST') return createRoomRoute(req, clientKey, options)
    return methodNotAllowed('GET, POST')
  }

  return null
}

async function createRoomRoute(req: Request, clientKey: string, { service, origins }: ApiOptions): Promise<Response> {
  if (!origins.allowsPost(req.headers.get('origin'))) {
    return errorResponse({ code: 'invalid-message', message: 'Origin not allowed' }, 403)
  }
  const tooLarge = () => errorResponse({ code: 'invalid-message', message: 'Request is too large' }, 413)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return tooLarge()
  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) return tooLarge()
  let body: unknown
  try {
    body = text === '' ? {} : JSON.parse(text)
  } catch {
    return errorResponse({ code: 'invalid-message', message: 'Request is not valid JSON' }, 400)
  }
  const outcome = await service.create(body, clientKey)
  if (outcome.ok) return json({ code: outcome.code })
  return errorResponse(outcome.error, createStatus(outcome))
}

/** `/api/rooms/<code>/ws` -> the code, or `null` when the path is not that route. */
export function wsRouteCode(pathname: string): { code: string; valid: boolean } | null {
  const match = /^\/api\/rooms\/([^/]+)\/ws$/.exec(pathname)
  if (!match) return null
  const code = (match[1] as string).toUpperCase()
  return { code, valid: isRoomCode(code) }
}
