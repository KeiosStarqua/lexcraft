import type { AvatarDeleteKey, AvatarId, AvatarJob } from '@/core'
import type { QuotaScope } from './avatar-api'

/**
 * The state machine of one avatar generation, pure (plan V2): upload, then
 * polling until the job is ready, failed, over quota, timed out or the network
 * is gone. The runner (`job-runner.ts`) feeds it events; the UI only renders
 * its state. No clock, no fetch, no React in here.
 */

/** Poll every 1.5 s; the server gives a provider call 45 s and sweeps a stuck job at 2 minutes. */
export const POLL_INTERVAL_MS = 1500
/** Give up waiting after 75 s without a verdict; "check again" resumes the same job. */
export const JOB_TIMEOUT_MS = 75_000
/** Consecutive failed polls before the screen says the network is gone. */
export const MAX_POLL_FAILURES = 3

export type FailReason = 'failed' | 'gone' | 'invalid' | 'error' | 'unavailable' | 'busy'

export type JobState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'uploading' }
  | { readonly phase: 'pending'; readonly jobId: string; readonly deleteKey: AvatarDeleteKey | null; readonly startedAt: number; readonly failures: number }
  | { readonly phase: 'ready'; readonly avatarId: AvatarId; readonly deleteKey: AvatarDeleteKey | null }
  | { readonly phase: 'failed'; readonly reason: FailReason }
  | { readonly phase: 'quota'; readonly scope: QuotaScope }
  /** Waiting took too long; the job may still finish, so `jobId` is kept for "check again". */
  | { readonly phase: 'timeout'; readonly jobId: string; readonly deleteKey: AvatarDeleteKey | null }
  /** No network. `jobId` is `null` when the upload itself never left; otherwise polling can resume. */
  | { readonly phase: 'offline'; readonly jobId: string | null; readonly deleteKey: AvatarDeleteKey | null }

export type JobEvent =
  | { readonly type: 'start' }
  | { readonly type: 'accepted'; readonly jobId: string; readonly deleteKey: AvatarDeleteKey | null; readonly now: number }
  | { readonly type: 'refused'; readonly kind: 'quota'; readonly scope: QuotaScope }
  | { readonly type: 'refused'; readonly kind: 'offline' }
  | { readonly type: 'refused'; readonly kind: FailReason }
  | { readonly type: 'polled'; readonly job: AvatarJob }
  | { readonly type: 'poll-failed'; readonly kind: 'offline' | 'gone' | 'error' }
  | { readonly type: 'tick'; readonly now: number }
  | { readonly type: 'resume'; readonly now: number }
  | { readonly type: 'cancel' }
  | { readonly type: 'reset' }

export const IDLE: JobState = { phase: 'idle' }

/** States the runner stops on (a "check again" or a new start leaves them). */
export function isSettled(state: JobState): boolean {
  return state.phase !== 'uploading' && state.phase !== 'pending'
}

export function reduceJob(state: JobState, event: JobEvent): JobState {
  switch (event.type) {
    case 'start':
      return { phase: 'uploading' }
    case 'reset':
    case 'cancel':
      return IDLE
    case 'accepted':
      if (state.phase !== 'uploading') return state
      return { phase: 'pending', jobId: event.jobId, deleteKey: event.deleteKey, startedAt: event.now, failures: 0 }
    case 'refused':
      if (state.phase !== 'uploading') return state
      if (event.kind === 'quota') return { phase: 'quota', scope: event.scope }
      if (event.kind === 'offline') return { phase: 'offline', jobId: null, deleteKey: null }
      return { phase: 'failed', reason: event.kind }
    case 'polled': {
      if (state.phase !== 'pending') return state
      const { job } = event
      if (job.status === 'ready' && job.avatarId !== null) return { phase: 'ready', avatarId: job.avatarId, deleteKey: state.deleteKey }
      if (job.status === 'ready') return { phase: 'failed', reason: 'error' }
      if (job.status === 'failed') {
        return job.quota !== 'ok' ? { phase: 'quota', scope: job.quota } : { phase: 'failed', reason: 'failed' }
      }
      return state.failures === 0 ? state : { ...state, failures: 0 }
    }
    case 'poll-failed': {
      if (state.phase !== 'pending') return state
      if (event.kind === 'gone') return { phase: 'failed', reason: 'gone' }
      const failures = state.failures + 1
      if (failures >= MAX_POLL_FAILURES) {
        return event.kind === 'offline'
          ? { phase: 'offline', jobId: state.jobId, deleteKey: state.deleteKey }
          : { phase: 'failed', reason: 'error' }
      }
      return { ...state, failures }
    }
    case 'tick':
      if (state.phase !== 'pending') return state
      return event.now - state.startedAt >= JOB_TIMEOUT_MS ? { phase: 'timeout', jobId: state.jobId, deleteKey: state.deleteKey } : state
    case 'resume':
      if ((state.phase === 'timeout' || state.phase === 'offline') && state.jobId !== null) {
        return { phase: 'pending', jobId: state.jobId, deleteKey: state.deleteKey, startedAt: event.now, failures: 0 }
      }
      return state
  }
}
