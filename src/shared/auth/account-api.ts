import { isProfile, type AccountConfig, type Profile } from '@/core'

/**
 * Same-origin calls to the account service (`/api/account/*`, plan 3.1). Every
 * function takes a `fetch` so tests run without a network. Nothing here throws
 * on a network or server failure: the account service is optional, so the
 * result says `down` and the app carries on as a guest.
 */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type SessionResult =
  | { readonly kind: 'guest' }
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'down' }

const isJson = (response: Response): boolean => (response.headers.get('content-type') ?? '').includes('application/json')

async function readJson(response: Response): Promise<unknown> {
  if (!isJson(response)) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

/**
 * `GET /api/account/profile`: `200` = signed in, `401` = guest. Anything else
 * (network error, `5xx`, a missing service answered with the app shell) means
 * the service is down.
 */
export async function fetchSession(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<SessionResult> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/profile', { signal, credentials: 'same-origin' })
  } catch {
    return { kind: 'down' }
  }
  if (response.status === 401) return { kind: 'guest' }
  if (!response.ok) return { kind: 'down' }
  const body = await readJson(response)
  return isProfile(body) ? { kind: 'signed-in', profile: body } : { kind: 'down' }
}

/** `GET /api/account/config`; `null` when the service is down. */
export async function fetchAccountConfig(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<AccountConfig | null> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/config', { signal })
  } catch {
    return null
  }
  if (!response.ok) return null
  const body = await readJson(response)
  if (typeof body !== 'object' || body === null) return null
  const { google, avatarGeneration } = body as Record<string, unknown>
  if (typeof google !== 'boolean') return null
  return { google, avatarGeneration: avatarGeneration === true }
}

export type MutationFailure = 'invalid' | 'signed-out' | 'down'
export type MutationResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: MutationFailure }

const failureOf = (status: number): MutationFailure =>
  status === 400 ? 'invalid' : status === 401 ? 'signed-out' : 'down'

/** `PUT /api/account/profile {nickname}`; the server sanitises and returns the stored profile. */
export async function saveNickname(nickname: string, fetchImpl: FetchLike = fetch): Promise<MutationResult<Profile>> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nickname }),
    })
  } catch {
    return { ok: false, reason: 'down' }
  }
  if (!response.ok) return { ok: false, reason: failureOf(response.status) }
  const body = await readJson(response)
  return isProfile(body) ? { ok: true, value: body } : { ok: false, reason: 'down' }
}

/** `DELETE /api/account/me`: removes the user, sessions, profile and (later) avatars and match links. */
export async function deleteAccount(fetchImpl: FetchLike = fetch): Promise<MutationResult<true>> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/me', { method: 'DELETE', credentials: 'same-origin' })
  } catch {
    return { ok: false, reason: 'down' }
  }
  return response.ok ? { ok: true, value: true } : { ok: false, reason: failureOf(response.status) }
}

/** Dev only (`account:dev`): `POST /api/account/dev/session {name}` sets a real session cookie. */
export async function devSignIn(name: string, fetchImpl: FetchLike = fetch): Promise<MutationResult<Profile>> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/dev/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    })
  } catch {
    return { ok: false, reason: 'down' }
  }
  if (!response.ok) return { ok: false, reason: response.status === 404 ? 'down' : failureOf(response.status) }
  const body = await readJson(response)
  return isProfile(body) ? { ok: true, value: body } : { ok: false, reason: 'down' }
}
