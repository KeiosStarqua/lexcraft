import type { AccountErrorBody, AccountErrorCode } from '@/core'

/**
 * HTTP helpers of the account service: JSON responses, the `Origin` policy
 * (same rules as `server/http.ts`, copied so `account/` imports nothing from
 * the removable rooms server) and a bounded JSON body reader.
 */

export const MAX_BODY_BYTES = 4096

const jsonHeaders = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extra } })
}

export function errorResponse(code: AccountErrorCode, message: string, status: number, extra: Record<string, string> = {}): Response {
  const body: AccountErrorBody = { error: { code, message } }
  return json(body, status, extra)
}

export const unauthorized = (): Response => errorResponse('unauthorized', 'Sign in required', 401)
export const notFound = (): Response => errorResponse('not-found', 'Not found', 404)
export const methodNotAllowed = (allow: readonly string[]): Response =>
  errorResponse('bad-request', 'Method not allowed', 405, { allow: allow.join(', ') })
export const notImplemented = (): Response => errorResponse('unavailable', 'Not available yet', 501)

/** Exact-match `Origin` allow-list for browser requests that change state. */
export interface OriginPolicy {
  /** A cross-origin browser write is refused; a request without `Origin` (curl, the rooms server) passes. */
  allowsWrite(origin: string | null): boolean
}

const trimSlash = (origin: string): string => origin.trim().replace(/\/+$/, '')

/**
 * `allowed` is the configured site origin(s). In dev mode `http://localhost:3000`
 * is added, and any `http://host:3000` so a phone on the LAN can reach the Vite
 * dev server (this service is bound to loopback then, so nothing is exposed).
 */
export function createOriginPolicy(allowed: readonly string[], dev: boolean): OriginPolicy {
  const exact = new Set(allowed.map(trimSlash).filter((origin) => origin !== ''))
  if (dev) exact.add('http://localhost:3000')
  const allows = (origin: string): boolean => exact.has(origin) || (dev && /^http:\/\/[^/\s]+:3000$/.test(origin))
  return { allowsWrite: (origin) => origin === null || allows(origin) }
}

export const isWriteMethod = (method: string): boolean => method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'

export type BodyResult = { ok: true; value: unknown } | { ok: false; response: Response }

/** Reads a JSON body of at most `MAX_BODY_BYTES`. An empty body is `{}`. */
export async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<BodyResult> {
  const tooLarge = (): BodyResult => ({ ok: false, response: errorResponse('payload-too-large', 'Request is too large', 413) })
  if (Number(req.headers.get('content-length') ?? 0) > maxBytes) return tooLarge()
  const text = await req.text()
  if (new TextEncoder().encode(text).length > maxBytes) return tooLarge()
  if (text === '') return { ok: true, value: {} }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false, response: errorResponse('bad-request', 'Request is not valid JSON', 400) }
  }
}
