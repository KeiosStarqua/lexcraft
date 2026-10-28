import type { AvatarStore } from './store'

/**
 * Avatar quotas (plan Q6, `DESIGN.md` "Selfie avatar"). A slot is RESERVED
 * when a job starts and GIVEN BACK when it fails, so a provider failure or
 * timeout never costs the user a try, while parallel requests cannot all pass
 * the check. Counters are per local day and keyed by salted hashes: no raw IP
 * and no user id is stored.
 *
 * Cost fence: `global` counts reserved slots (the daily cap). `attempts`
 * counts every provider call and is never given back, because a failed call
 * can still be billed; it stops a failing provider from burning money
 * unnoticed (ceiling = `ATTEMPTS_FACTOR` x cap).
 */

export const USER_DAILY_LIMIT = 5
export const GUEST_DAILY_LIMIT = 10
export const ATTEMPTS_FACTOR = 2
/** The quota day rolls over at midnight in Vietnam (UTC+7), where the venues are. */
export const QUOTA_DAY_OFFSET_MS = 7 * 60 * 60 * 1000

const GLOBAL_KEY = 'global'
const ATTEMPTS_KEY = 'attempts'

export type QuotaSubject = { readonly kind: 'user'; readonly id: string } | { readonly kind: 'guest'; readonly ip: string | null }

export type QuotaScope = 'user' | 'guest' | 'global'

export interface QuotaSlot {
  readonly day: string
  readonly key: string
}

export type Reservation = { readonly ok: true; readonly slot: QuotaSlot } | { readonly ok: false; readonly scope: QuotaScope }

export interface Quota {
  /** Checks every limit and, if all pass, takes a slot. One transaction. */
  reserve(subject: QuotaSubject): Reservation
  /**
   * Gives a slot back (job failed). The `attempts` counter keeps its count,
   * unless the provider was never called (`undoAttempt`).
   */
  release(slot: QuotaSlot, undoAttempt?: boolean): void
  /** Drops counters of days before yesterday. */
  prune(): number
  dayOf(ms: number): string
}

export interface QuotaDeps {
  readonly store: AvatarStore
  readonly transaction: <T>(fn: () => T) => T
  readonly now: () => number
  /** Salt source for hashing subjects; stays server-side. */
  readonly secret: string
  readonly dailyCap: number
}

/** SHA-256 hex, synchronous (Bun's hasher) so a reservation stays inside one SQLite transaction. */
const sha256 = (text: string): string => new Bun.CryptoHasher('sha256').update(text).digest('hex')

export function createQuota(deps: QuotaDeps): Quota {
  const { store } = deps
  const dayOf = (ms: number): string => new Date(ms + QUOTA_DAY_OFFSET_MS).toISOString().slice(0, 10)
  const subjectKey = (day: string, subject: QuotaSubject): string =>
    subject.kind === 'user'
      ? sha256(`${deps.secret}|avatar-usage|${day}|user|${subject.id}`)
      : sha256(`${deps.secret}|avatar-usage|${day}|guest|${subject.ip ?? 'unknown'}`)

  return {
    dayOf,
    reserve(subject) {
      const day = dayOf(deps.now())
      const key = subjectKey(day, subject)
      const limit = subject.kind === 'user' ? USER_DAILY_LIMIT : GUEST_DAILY_LIMIT
      return deps.transaction((): Reservation => {
        if (store.usage(day, GLOBAL_KEY) >= deps.dailyCap) return { ok: false, scope: 'global' }
        if (store.usage(day, ATTEMPTS_KEY) >= deps.dailyCap * ATTEMPTS_FACTOR) return { ok: false, scope: 'global' }
        if (store.usage(day, key) >= limit) return { ok: false, scope: subject.kind }
        store.addUsage(day, key, 1)
        store.addUsage(day, GLOBAL_KEY, 1)
        store.addUsage(day, ATTEMPTS_KEY, 1)
        return { ok: true, slot: { day, key } }
      })
    },
    release(slot, undoAttempt = false) {
      deps.transaction(() => {
        store.addUsage(slot.day, slot.key, -1)
        store.addUsage(slot.day, GLOBAL_KEY, -1)
        if (undoAttempt) store.addUsage(slot.day, ATTEMPTS_KEY, -1)
      })
    },
    prune() {
      // Keep today and yesterday: a job that crosses midnight still releases into its own day.
      return store.pruneUsageBefore(dayOf(deps.now() - 24 * 60 * 60 * 1000))
    },
  }
}
