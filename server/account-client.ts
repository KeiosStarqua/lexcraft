import { ACCOUNT_INTERNAL_PREFIX, serializeMatchRecordInput, type MatchRecordInput } from '@/core'
import { silentLogger, type Logger } from './logger'

/**
 * Posts finished-game records to the account service (Beer House Phase 1,
 * plan unit F2, `docs/plans/2026-10-28-beer-house-phase1.md` 3.3). The only
 * outbound call of the rooms server, and optional: with no URL or token
 * configured `createAccountClient` is never built and nothing is posted.
 *
 * The game never waits for it. `record` returns at once; a failure retries in
 * memory after 5 s, 30 s and 2 min, then `account-record-dropped` is logged
 * and the record is given up (the accepted loss window). The room id is the
 * idempotency key at the account service, so a retry cannot duplicate.
 * Nothing sensitive is logged: no token, nickname or user id, only the room
 * code, the attempt count and a status.
 */

export const RETRY_DELAYS_MS: readonly number[] = [5_000, 30_000, 120_000]
export const POST_TIMEOUT_MS = 5_000

export interface MatchRecorder {
  /** Queues `record`; `label` (the room code) is only for logs. */
  record(record: MatchRecordInput, label: string): void
  /** Records still waiting to be delivered or retried. */
  pending(): number
  /** Cancels every retry timer (shutdown). */
  stop(): void
}

export interface AccountClientOptions {
  /** Base URL of the account service, e.g. `http://lexcraft-account:3022`. */
  readonly url: string
  /** The shared `ACCOUNT_INTERNAL_TOKEN`. */
  readonly token: string
  readonly logger?: Logger
  /** Retry waits in order; one more attempt follows each. Tests shorten them. */
  readonly retryDelaysMs?: readonly number[]
  readonly timeoutMs?: number
  readonly fetch?: typeof fetch
}

/** Worth trying again: a network error, a timeout, a server error or "slow down". Anything else will not change on a retry. */
const retryable = (status: number): boolean => status >= 500 || status === 408 || status === 429

export function createAccountClient(options: AccountClientOptions): MatchRecorder {
  const log = options.logger ?? silentLogger
  const delays = options.retryDelaysMs ?? RETRY_DELAYS_MS
  const doFetch = options.fetch ?? fetch
  const endpoint = `${options.url.replace(/\/+$/, '')}${ACCOUNT_INTERNAL_PREFIX}matches`
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let waiting = 0
  let stopped = false

  /** `done`: delivered. `retry`: try again. `refused`: the service will never accept this record. */
  async function post(body: string): Promise<'done' | 'retry' | 'refused'> {
    try {
      const response = await doFetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${options.token}` },
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? POST_TIMEOUT_MS),
      })
      await response.body?.cancel()
      if (response.ok) return 'done'
      return retryable(response.status) ? 'retry' : 'refused'
    } catch {
      return 'retry'
    }
  }

  function attempt(body: string, label: string, tries: number): void {
    void post(body).then((outcome) => {
      if (outcome === 'done') {
        waiting -= 1
        log('account.record.posted', { code: label, attempts: tries })
        return
      }
      const delay = delays[tries - 1]
      if (outcome === 'refused' || delay === undefined || stopped) {
        waiting -= 1
        log('account-record-dropped', { code: label, attempts: tries, refused: outcome === 'refused' })
        return
      }
      log('account.record.retry', { code: label, attempts: tries, inMs: delay })
      const timer = setTimeout(() => {
        timers.delete(timer)
        attempt(body, label, tries + 1)
      }, delay)
      timer.unref?.()
      timers.add(timer)
    })
  }

  return {
    record(record, label) {
      if (stopped) return
      waiting += 1
      attempt(serializeMatchRecordInput(record), label, 1)
    },
    pending: () => waiting,
    stop() {
      stopped = true
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      waiting = 0
    },
  }
}
