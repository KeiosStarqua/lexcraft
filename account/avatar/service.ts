import type { Database } from 'bun:sqlite'
import { timingSafeEqual } from 'node:crypto'
import { createAvatarDeleteKey, createAvatarId, isAvatarId, type AvatarId, type AvatarJob, type AvatarUploadMime } from '@/core'
import type { Logger } from '../logger'
import { AvatarImageError, finalizeAvatar } from './pipeline'
import { createQuota, type Quota, type QuotaScope, type QuotaSlot, type QuotaSubject } from './quota'
import { loadStockAvatars } from './stock'
import { STOCK_STYLE, STYLE_ID } from './style'
import { createAvatarStore, type AvatarImage, type AvatarStore } from './store'
import { PROVIDER_TIMEOUT_MS, StylizeError, type AvatarStylizer } from './stylizer'

/**
 * The avatar service (plan V1): the one place that knows how a selfie
 * becomes a stored avatar. Routes call it and never touch SQL or the provider.
 *
 * Lifecycle of a job: `submit` reserves a quota slot, inserts a `pending` row
 * and starts the provider call in the background (the selfie lives only in
 * that closure). The call has a hard deadline. On success the provider image
 * goes through the pipeline and only the 256 px WebP is stored (`ready`). On
 * any failure the row becomes `failed` and the quota slot is given back.
 * Jobs are in memory, so a restart drops them: the startup sweep fails the
 * rows they left `pending`.
 */

export const STUCK_AFTER_MS = 2 * 60 * 1000
export const SWEEP_INTERVAL_MS = 30 * 1000
const FAILED_ROW_TTL_MS = 24 * 60 * 60 * 1000
const FINISHED_JOB_TTL_MS = 10 * 60 * 1000
/** Parallel provider calls: per quota key and in total (protects cost and latency). */
export const MAX_INFLIGHT_PER_KEY = 2
export const MAX_INFLIGHT_TOTAL = 4

export interface AvatarServiceDeps {
  readonly db: Database
  readonly now: () => number
  readonly logger: Logger
  /** Salts the quota hashes (server-side only). */
  readonly secret: string
  readonly dailyCap: number
  /** `null`: generation is off (`AVATAR_PROVIDER=off`, or no key); stock avatars still work. */
  readonly stylizer: AvatarStylizer | null
  readonly timeoutMs?: number
  readonly sweepIntervalMs?: number
  readonly stuckAfterMs?: number
  /** Tests make ids predictable. Defaults to the CSPRNG. */
  readonly randomBytes?: (length: number) => Uint8Array
}

export interface SubmitInput {
  readonly subject: QuotaSubject
  readonly bytes: Uint8Array
  readonly mime: AvatarUploadMime
  readonly consentVersion: string
}

export type SubmitResult =
  | { readonly ok: true; readonly jobId: string; readonly deleteKey: string | null }
  | { readonly ok: false; readonly reason: 'unavailable' | 'busy' }
  | { readonly ok: false; readonly reason: 'quota'; readonly scope: QuotaScope }

export interface OwnerProof {
  /** The signed-in user, if any. */
  readonly userId: string | null
  readonly deleteKey: string | null
}

export type AccessResult = 'ok' | 'not-found' | 'forbidden'

export interface AvatarService {
  /** Generation is on (a stylizer is configured). Stock avatars never depend on it. */
  readonly enabled: boolean
  submit(input: SubmitInput): SubmitResult
  job(jobId: string): AvatarJob | null
  image(id: string): AvatarImage | null
  stock(): AvatarId[]
  remove(id: string, proof: OwnerProof): AccessResult
  /** Sets the profile's avatar; a guest avatar proven by `deleteKey` becomes the user's. */
  attach(userId: string, id: string, deleteKey: string | null): AccessResult
  detach(userId: string): void
  /** Fails stuck jobs, gives their quota back, prunes old rows and counters. Returns the jobs failed. */
  sweep(): number
  eraseUser(userId: string): void
  stop(): void
}

interface JobEntry {
  readonly avatarId: AvatarId
  status: AvatarJob['status']
  message: string | null
  finishedAt: number | null
}

const FAILURE_MESSAGE: Record<'timeout' | 'blocked' | 'other' | 'stuck', string> = {
  timeout: 'Making the avatar took too long. Please try again, or pick a stock avatar.',
  blocked: 'We could not make an avatar from this photo. Try another photo, or pick a stock avatar.',
  other: 'The avatar could not be made. Please try again, or pick a stock avatar.',
  stuck: 'The avatar could not be made. Please try again, or pick a stock avatar.',
}

const sha256Hex = (text: string): string => new Bun.CryptoHasher('sha256').update(text).digest('hex')

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Rejects when `signal` aborts, whether or not the work honours it. */
function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) reject(new StylizeError('timeout'))
    else signal.addEventListener('abort', () => reject(new StylizeError('timeout')), { once: true })
  })
}

export async function createAvatarService(deps: AvatarServiceDeps): Promise<AvatarService> {
  const { db, now, logger, stylizer } = deps
  const store: AvatarStore = createAvatarStore(db)
  const quota: Quota = createQuota({ store, transaction: (fn) => db.transaction(fn)(), now, secret: deps.secret, dailyCap: deps.dailyCap })
  const timeoutMs = deps.timeoutMs ?? PROVIDER_TIMEOUT_MS
  const stuckAfterMs = deps.stuckAfterMs ?? STUCK_AFTER_MS
  const random = deps.randomBytes ?? ((length: number) => crypto.getRandomValues(new Uint8Array(length)))

  let stopped = false
  const jobs = new Map<string, JobEntry>()
  const inflight = new Map<string, AbortController>() // jobId -> controller
  const inflightByKey = new Map<string, number>()

  for (const stock of await loadStockAvatars()) store.upsertStock(stock.id, STOCK_STYLE, { mime: stock.mime, bytes: stock.bytes }, now())

  const giveBack = (slot: { day: string; key: string } | null): void => {
    if (slot) quota.release(slot as QuotaSlot)
  }

  const fail = (jobId: string, avatarId: AvatarId, kind: keyof typeof FAILURE_MESSAGE): void => {
    giveBack(store.markFailed(avatarId))
    const job = jobs.get(jobId)
    if (job && job.status === 'pending') {
      job.status = 'failed'
      job.message = FAILURE_MESSAGE[kind]
      job.finishedAt = now()
    }
  }

  async function run(jobId: string, avatarId: AvatarId, slotKey: string, input: { bytes: Uint8Array; mime: AvatarUploadMime }): Promise<void> {
    const controller = new AbortController()
    inflight.set(jobId, controller)
    inflightByKey.set(slotKey, (inflightByKey.get(slotKey) ?? 0) + 1)
    const startedAt = now()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const output = await Promise.race([(stylizer as AvatarStylizer).stylize(input, controller.signal), untilAborted(controller.signal)])
      const final = await finalizeAvatar(output.bytes)
      if (stopped) return
      if (!store.markReady(avatarId, { mime: final.mime, bytes: final.bytes })) {
        // Deleted or erased while it ran: nothing to keep.
        const job = jobs.get(jobId)
        if (job) {
          job.status = 'failed'
          job.message = 'The avatar was cancelled.'
          job.finishedAt = now()
        }
        logger('avatar.job', { outcome: 'cancelled', provider: (stylizer as AvatarStylizer).name, ms: now() - startedAt })
        return
      }
      const job = jobs.get(jobId)
      if (job) {
        job.status = 'ready'
        job.finishedAt = now()
      }
      logger('avatar.job', { outcome: 'ready', provider: (stylizer as AvatarStylizer).name, ms: now() - startedAt, bytes: final.bytes.length })
    } catch (error) {
      if (stopped) return
      let kind: keyof typeof FAILURE_MESSAGE = 'other'
      let reason = 'error'
      let status: number | null = null
      if (error instanceof StylizeError) {
        reason = error.reason
        status = error.status
        kind = error.reason === 'timeout' ? 'timeout' : error.reason === 'blocked' ? 'blocked' : 'other'
      } else if (error instanceof AvatarImageError) {
        reason = `image-${error.detail}`
      }
      fail(jobId, avatarId, kind)
      logger('avatar.job', { outcome: 'failed', provider: (stylizer as AvatarStylizer).name, reason, status, ms: now() - startedAt })
    } finally {
      clearTimeout(timer)
      inflight.delete(jobId)
      const left = (inflightByKey.get(slotKey) ?? 1) - 1
      if (left <= 0) inflightByKey.delete(slotKey)
      else inflightByKey.set(slotKey, left)
    }
  }

  const keyOk = (hash: string | null, provided: string | null): boolean => hash !== null && provided !== null && sameHash(hash, sha256Hex(provided))

  function sweep(all = false): number {
    const cutoff = all ? now() + 1 : now() - stuckAfterMs
    let failed = 0
    for (const row of store.pendingBefore(cutoff)) {
      giveBack(store.markFailed(row.id))
      for (const [jobId, job] of jobs) {
        if (job.avatarId === row.id && job.status === 'pending') {
          job.status = 'failed'
          job.message = FAILURE_MESSAGE.stuck
          job.finishedAt = now()
          inflight.get(jobId)?.abort()
        }
      }
      failed++
    }
    store.deleteFailedBefore(now() - FAILED_ROW_TTL_MS)
    quota.prune()
    for (const [jobId, job] of jobs) if (job.finishedAt !== null && now() - job.finishedAt > FINISHED_JOB_TTL_MS) jobs.delete(jobId)
    if (failed > 0) logger('avatar.sweep', { failed })
    return failed
  }

  // Jobs do not survive a restart: whatever the last process left pending is dead.
  sweep(true)
  const timer = setInterval(() => sweep(), deps.sweepIntervalMs ?? SWEEP_INTERVAL_MS)
  timer.unref?.()

  return {
    enabled: stylizer !== null,

    submit(input) {
      if (stylizer === null) return { ok: false, reason: 'unavailable' }
      if (inflight.size >= MAX_INFLIGHT_TOTAL) return { ok: false, reason: 'busy' }
      const reservation = quota.reserve(input.subject)
      if (!reservation.ok) {
        logger('avatar.refused', { scope: reservation.scope })
        return { ok: false, reason: 'quota', scope: reservation.scope }
      }
      const { slot } = reservation
      if ((inflightByKey.get(slot.key) ?? 0) >= MAX_INFLIGHT_PER_KEY) {
        quota.release(slot, true)
        return { ok: false, reason: 'busy' }
      }
      const avatarId = createAvatarId(random(16))
      const jobId = createAvatarId(random(16)) as string
      const deleteKey = input.subject.kind === 'guest' ? createAvatarDeleteKey(random(16)) : null
      try {
        store.insertPending({
          id: avatarId,
          ownerUserId: input.subject.kind === 'user' ? input.subject.id : null,
          style: STYLE_ID,
          consentVersion: input.consentVersion,
          createdAt: now(),
          deleteKeyHash: deleteKey === null ? null : sha256Hex(deleteKey),
          quotaDay: slot.day,
          quotaKey: slot.key,
        })
      } catch (error) {
        quota.release(slot, true)
        throw error
      }
      jobs.set(jobId, { avatarId, status: 'pending', message: null, finishedAt: null })
      // Fire and forget: `run` never rejects (it settles the job itself).
      run(jobId, avatarId, slot.key, { bytes: input.bytes, mime: input.mime }).catch(() => {
        if (!stopped) logger('avatar.job', { outcome: 'error' })
      })
      return { ok: true, jobId, deleteKey }
    },

    job(jobId) {
      const entry = jobs.get(jobId)
      if (!entry) return null
      return {
        status: entry.status,
        avatarId: entry.status === 'ready' ? entry.avatarId : null,
        message: entry.status === 'failed' ? entry.message : null,
        quota: 'ok',
      }
    },

    image: (id) => (isAvatarId(id) ? store.image(id) : null),
    stock: () => store.stockIds(),

    remove(id, proof) {
      if (!isAvatarId(id)) return 'not-found'
      const row = store.get(id)
      if (!row) return 'not-found'
      if (row.style === STOCK_STYLE) return 'forbidden'
      const owner = proof.userId !== null && row.ownerUserId === proof.userId
      if (!owner && !keyOk(row.deleteKeyHash, proof.deleteKey)) return 'forbidden'
      store.remove(id)
      return 'ok'
    },

    attach(userId, id, deleteKey) {
      if (!isAvatarId(id)) return 'not-found'
      const row = store.get(id)
      if (!row || row.status !== 'ready') return 'not-found'
      const allowed = row.style === STOCK_STYLE || row.ownerUserId === userId || (row.ownerUserId === null && keyOk(row.deleteKeyHash, deleteKey))
      if (!allowed) return 'forbidden'
      store.attach(userId, id, now())
      return 'ok'
    },

    detach(userId) {
      store.clearProfileAvatar(userId, now())
    },

    sweep: () => sweep(),
    eraseUser: (userId) => void store.removeByOwner(userId),

    stop() {
      stopped = true
      clearInterval(timer)
      for (const controller of inflight.values()) controller.abort()
    },
  }
}
