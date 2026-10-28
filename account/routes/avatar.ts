import {
  AVATAR_CONSENT_VERSION,
  isAvatarDeleteKey,
  isAvatarId,
  parseAvatarUploadMime,
  type AvatarUploadResponse,
} from '@/core'
import { MAX_SELFIE_BYTES, readBoundedBytes, sniffImage, type AccessResult, type OwnerProof } from '../avatar'
import { CLIENT_IP_HEADER } from '../auth'
import { errorResponse, json, readJson } from '../http'
import { profileOf, requireUser, type Route, type RouteArgs } from './types'

/**
 * The avatar routes (plan V1). Signed-in users and guests share the upload:
 * a session makes the avatar the user's; without one the answer carries a
 * `deleteKey` that is the guest's only proof of ownership. Stock avatars
 * need no provider and no quota.
 */

const STOCK_HINT = 'You can pick a stock avatar instead.'

const FORBIDDEN = (): Response => errorResponse('forbidden', 'You cannot change this avatar', 403)
const NOT_FOUND = (): Response => errorResponse('not-found', 'Avatar not found', 404)

const refusal = (result: Exclude<AccessResult, 'ok'>): Response => (result === 'forbidden' ? FORBIDDEN() : NOT_FOUND())

/** The optional `deleteKey` of a JSON body, `null` when absent, `undefined` when present but malformed. */
function deleteKeyOf(body: unknown): string | null | undefined {
  if (typeof body !== 'object' || body === null) return null
  const value = (body as { deleteKey?: unknown }).deleteKey
  if (value === undefined || value === null) return null
  return isAvatarDeleteKey(value) ? value : undefined
}

async function proofOf(args: RouteArgs, body: unknown): Promise<OwnerProof | Response> {
  const key = deleteKeyOf(body)
  if (key === undefined) return errorResponse('bad-request', 'deleteKey is not valid', 400)
  const user = await args.ctx.auth.session(args.req.headers)
  return { userId: user?.userId ?? null, deleteKey: key }
}

export const avatarRoutes: readonly Route[] = [
  {
    method: 'POST',
    path: '/api/account/avatar',
    async handle(args) {
      const { req, ctx } = args
      if (!ctx.avatars.enabled) {
        return errorResponse('unavailable', `Avatar creation is not available right now. ${STOCK_HINT}`, 503)
      }
      if (req.headers.get('x-selfie-consent') !== AVATAR_CONSENT_VERSION) {
        return errorResponse('consent-required', 'Confirm the photo consent before sending a photo', 400)
      }
      const mime = parseAvatarUploadMime(req.headers.get('content-type'))
      if (mime === null) return errorResponse('unsupported-media-type', 'Send a JPEG, PNG or WebP photo', 415)

      const body = await readBoundedBytes(req, MAX_SELFIE_BYTES)
      if (!body.ok) return body.response
      if (sniffImage(body.bytes) !== mime) {
        return errorResponse('unsupported-media-type', 'The file is not the image type it claims to be', 415)
      }

      const user = await ctx.auth.session(req.headers)
      const subject = user
        ? ({ kind: 'user', id: user.userId } as const)
        : ({ kind: 'guest', ip: req.headers.get(CLIENT_IP_HEADER) } as const)
      const result = ctx.avatars.submit({ subject, bytes: body.bytes, mime, consentVersion: AVATAR_CONSENT_VERSION })

      if (!result.ok) {
        if (result.reason === 'quota') {
          const message =
            result.scope === 'global'
              ? `Avatar creation has reached its limit for today. ${STOCK_HINT}`
              : `You have used all of today's avatar tries. ${STOCK_HINT}`
          return errorResponse('quota-exceeded', message, 429, { 'x-avatar-quota': result.scope, 'x-avatar-fallback': 'stock' })
        }
        if (result.reason === 'busy') {
          return errorResponse('unavailable', 'Many avatars are being made right now. Wait a moment and try again.', 503, { 'retry-after': '30' })
        }
        return errorResponse('unavailable', `Avatar creation is not available right now. ${STOCK_HINT}`, 503)
      }
      const response: AvatarUploadResponse = { jobId: result.jobId, deleteKey: result.deleteKey as AvatarUploadResponse['deleteKey'] }
      return json(response, 202)
    },
  },

  {
    method: 'GET',
    path: '/api/account/avatar/stock',
    handle({ ctx }) {
      return json({ avatars: ctx.avatars.stock() })
    },
  },

  {
    method: 'GET',
    path: '/api/account/avatar/jobs/:jobId',
    handle({ ctx, params }) {
      const job = ctx.avatars.job(params.jobId ?? '')
      return job ? json(job) : errorResponse('not-found', 'Job not found', 404)
    },
  },

  {
    method: 'GET',
    path: '/api/account/avatar/:id.webp',
    handle({ ctx, params }) {
      const id = params.id ?? ''
      const image = isAvatarId(id) ? ctx.avatars.image(id) : null
      if (!image) return NOT_FOUND()
      return new Response(image.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          'content-type': image.mime,
          // The id is a 128-bit capability and the picture behind it never changes.
          'cache-control': 'public, max-age=31536000, immutable',
          'x-content-type-options': 'nosniff',
        },
      })
    },
  },

  {
    method: 'DELETE',
    path: '/api/account/avatar/:id',
    async handle(args) {
      const body = await readJson(args.req)
      if (!body.ok) return body.response
      const proof = await proofOf(args, body.value)
      if (proof instanceof Response) return proof
      const result = args.ctx.avatars.remove(args.params.id ?? '', proof)
      return result === 'ok' ? json({ deleted: true }) : refusal(result)
    },
  },

  {
    method: 'PUT',
    path: '/api/account/profile/avatar',
    async handle(args) {
      const user = await requireUser(args)
      if (user instanceof Response) return user
      const body = await readJson(args.req)
      if (!body.ok) return body.response
      const value = body.value as { avatarId?: unknown }
      const { ctx } = args
      profileOf(ctx, user)

      if (value.avatarId === null) {
        ctx.avatars.detach(user.userId)
      } else {
        if (!isAvatarId(value.avatarId)) return errorResponse('bad-request', 'avatarId is not valid', 400)
        const key = deleteKeyOf(body.value)
        if (key === undefined) return errorResponse('bad-request', 'deleteKey is not valid', 400)
        const result = ctx.avatars.attach(user.userId, value.avatarId, key)
        if (result !== 'ok') return refusal(result)
      }
      return json(profileOf(ctx, user))
    },
  },
]
