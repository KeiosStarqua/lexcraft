import {
  isAvatarDeleteKey,
  isAvatarId,
  isProfile,
  type AvatarDeleteKey,
  type AvatarId,
  type AvatarJob,
  type AvatarJobStatus,
  type Profile,
} from '@/core'
import type { FetchLike, MutationResult } from '@/shared/auth'
import { CONSENT_VERSION } from './consent'

/**
 * Same-origin calls to the avatar routes of the account service (`/api/account/avatar*`,
 * plan 4.3). Every function takes a `fetch` so tests run without a network, and
 * none throws: a network failure is `offline`, anything unexpected is `error`.
 * The user-facing wording comes from `copy.ts`, never from the server message.
 */

/** `GET /api/account/avatar/stock`: additive to the A0 `AccountApi` table. */
export interface StockAvatarsResponse {
  readonly avatars: readonly AvatarId[]
}

export type QuotaScope = 'user' | 'guest' | 'global'

export type UploadResult =
  | { readonly ok: true; readonly jobId: string; readonly deleteKey: AvatarDeleteKey | null }
  | { readonly ok: false; readonly kind: 'quota'; readonly scope: QuotaScope }
  | { readonly ok: false; readonly kind: 'unavailable' | 'busy' | 'invalid' | 'consent' | 'offline' | 'error' }

export type JobResult =
  | { readonly ok: true; readonly job: AvatarJob }
  | { readonly ok: false; readonly kind: 'gone' | 'offline' | 'error' }

const isJson = (response: Response): boolean => (response.headers.get('content-type') ?? '').includes('application/json')

async function readJson(response: Response): Promise<unknown> {
  if (!isJson(response)) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

const scopeOf = (header: string | null): QuotaScope => (header === 'guest' || header === 'global' ? header : 'user')

/** `POST /api/account/avatar`: the re-encoded selfie as the raw body, with the consent header. */
export async function uploadSelfie(image: Blob, fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<UploadResult> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/avatar', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': image.type, 'x-selfie-consent': CONSENT_VERSION },
      body: image,
      signal,
    })
  } catch {
    return { ok: false, kind: 'offline' }
  }
  if (response.status === 202) {
    const body = (await readJson(response)) as { jobId?: unknown; deleteKey?: unknown } | null
    if (typeof body?.jobId !== 'string' || body.jobId === '') return { ok: false, kind: 'error' }
    const key = body.deleteKey
    if (key === null || key === undefined) return { ok: true, jobId: body.jobId, deleteKey: null }
    return isAvatarDeleteKey(key) ? { ok: true, jobId: body.jobId, deleteKey: key } : { ok: false, kind: 'error' }
  }
  if (response.status === 429) return { ok: false, kind: 'quota', scope: scopeOf(response.headers.get('x-avatar-quota')) }
  if (response.status === 503) {
    return { ok: false, kind: response.headers.has('retry-after') ? 'busy' : 'unavailable' }
  }
  if (response.status === 400) {
    const body = (await readJson(response)) as { error?: { code?: unknown } } | null
    return { ok: false, kind: body?.error?.code === 'consent-required' ? 'consent' : 'invalid' }
  }
  if (response.status === 413 || response.status === 415) return { ok: false, kind: 'invalid' }
  return { ok: false, kind: 'error' }
}

const JOB_STATUSES: readonly AvatarJobStatus[] = ['pending', 'ready', 'failed']

function isJob(value: unknown): value is AvatarJob {
  if (typeof value !== 'object' || value === null) return false
  const { status, avatarId, quota } = value as Record<string, unknown>
  if (!JOB_STATUSES.includes(status as AvatarJobStatus)) return false
  if (avatarId !== null && !isAvatarId(avatarId)) return false
  return quota === 'ok' || quota === 'user' || quota === 'guest' || quota === 'global'
}

/** `GET /api/account/avatar/jobs/:jobId`. `gone` = the server no longer knows the job (restart or sweep). */
export async function fetchAvatarJob(jobId: string, fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<JobResult> {
  let response: Response
  try {
    response = await fetchImpl(`/api/account/avatar/jobs/${encodeURIComponent(jobId)}`, { credentials: 'same-origin', signal })
  } catch {
    return { ok: false, kind: 'offline' }
  }
  if (response.status === 404) return { ok: false, kind: 'gone' }
  if (!response.ok) return { ok: false, kind: 'error' }
  const body = await readJson(response)
  return isJob(body) ? { ok: true, job: body } : { ok: false, kind: 'error' }
}

/** `GET /api/account/avatar/stock`; `null` when the service is down. */
export async function fetchStockAvatars(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<readonly AvatarId[] | null> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/avatar/stock', { signal })
  } catch {
    return null
  }
  if (!response.ok) return null
  const body = (await readJson(response)) as Partial<StockAvatarsResponse> | null
  if (!Array.isArray(body?.avatars)) return null
  return body.avatars.filter(isAvatarId)
}

type Failure = 'invalid' | 'signed-out' | 'forbidden' | 'down'
export type AvatarMutation<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: Failure }

const failureOf = (status: number): Failure =>
  status === 400 || status === 404 ? 'invalid' : status === 401 ? 'signed-out' : status === 403 ? 'forbidden' : 'down'

const JSON_HEADERS = { 'content-type': 'application/json' }

/** `PUT /api/account/profile/avatar {avatarId:null}`: the profile shows initials again; the avatar row is deleted separately. */
export async function detachAvatar(fetchImpl: FetchLike = fetch): Promise<AvatarMutation<Profile>> {
  return putProfileAvatar({ avatarId: null }, fetchImpl)
}

/** `PUT /api/account/profile/avatar`: attach a stock avatar, a signed-in user's own avatar, or a guest avatar with its key. */
export async function attachAvatar(
  avatarId: AvatarId,
  deleteKey: AvatarDeleteKey | null,
  fetchImpl: FetchLike = fetch,
): Promise<AvatarMutation<Profile>> {
  return putProfileAvatar(deleteKey === null ? { avatarId } : { avatarId, deleteKey }, fetchImpl)
}

async function putProfileAvatar(payload: object, fetchImpl: FetchLike): Promise<AvatarMutation<Profile>> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/profile/avatar', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    })
  } catch {
    return { ok: false, reason: 'down' }
  }
  if (!response.ok) return { ok: false, reason: failureOf(response.status) }
  const body = await readJson(response)
  return isProfile(body) ? { ok: true, value: body } : { ok: false, reason: 'down' }
}

/** `DELETE /api/account/avatar/:id`: the signed-in owner (session) or a guest (`deleteKey`). */
export async function deleteAvatar(id: AvatarId, deleteKey: AvatarDeleteKey | null, fetchImpl: FetchLike = fetch): Promise<AvatarMutation<true>> {
  let response: Response
  try {
    response = await fetchImpl(`/api/account/avatar/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(deleteKey === null ? {} : { deleteKey }),
    })
  } catch {
    return { ok: false, reason: 'down' }
  }
  return response.ok ? { ok: true, value: true } : { ok: false, reason: failureOf(response.status) }
}

/** `PUT /api/account/profile {ageAffirmed:true}`: records the 18+ tick of a signed-in user. */
export async function affirmAge(fetchImpl: FetchLike = fetch): Promise<MutationResult<Profile>> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify({ ageAffirmed: true }),
    })
  } catch {
    return { ok: false, reason: 'down' }
  }
  if (!response.ok) return { ok: false, reason: response.status === 401 ? 'signed-out' : response.status === 400 ? 'invalid' : 'down' }
  const body = await readJson(response)
  return isProfile(body) ? { ok: true, value: body } : { ok: false, reason: 'down' }
}
