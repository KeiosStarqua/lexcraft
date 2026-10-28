import { describe, expect, test } from 'bun:test'
import { createAvatarDeleteKey, createAvatarId, type AvatarJob } from '@/core'
import { consentReady, NO_CONSENT, toggleTick } from './consent'
import type { JobResult, UploadResult } from './avatar-api'
import { IDLE, JOB_TIMEOUT_MS, MAX_POLL_FAILURES, POLL_INTERVAL_MS, isSettled, reduceJob, type JobEvent, type JobState } from './job'
import { pollUntilSettled, resumeGeneration, startGeneration, type RunnerDeps } from './job-runner'

const avatarId = createAvatarId(new Uint8Array(16).fill(3))
const deleteKey = createAvatarDeleteKey(new Uint8Array(16).fill(5))

const pendingJob: AvatarJob = { status: 'pending', avatarId: null, message: null, quota: 'ok' }
const readyJob: AvatarJob = { status: 'ready', avatarId, message: null, quota: 'ok' }
const failedJob: AvatarJob = { status: 'failed', avatarId: null, message: 'x', quota: 'ok' }

const fold = (events: JobEvent[], from: JobState = IDLE): JobState => events.reduce(reduceJob, from)
const accepted = (now = 0): JobEvent => ({ type: 'accepted', jobId: 'job-1', deleteKey, now })

describe('reduceJob', () => {
  test('pending to ready keeps the delete key for the preview', () => {
    const state = fold([{ type: 'start' }, accepted(), { type: 'polled', job: pendingJob }, { type: 'polled', job: readyJob }])
    expect(state).toEqual({ phase: 'ready', avatarId, deleteKey })
  })
  test('a failed job is failed, and a failed job with a quota flag is quota', () => {
    const base = fold([{ type: 'start' }, accepted()])
    expect(reduceJob(base, { type: 'polled', job: failedJob })).toEqual({ phase: 'failed', reason: 'failed' })
    expect(reduceJob(base, { type: 'polled', job: { ...failedJob, quota: 'user' } })).toEqual({ phase: 'quota', scope: 'user' })
  })
  test('a ready job without an avatar id is an error, not a blank preview', () => {
    const base = fold([{ type: 'start' }, accepted()])
    expect(reduceJob(base, { type: 'polled', job: { ...readyJob, avatarId: null } })).toEqual({ phase: 'failed', reason: 'error' })
  })
  test('the upload refusal maps to quota (with its scope), offline and plain failures', () => {
    const uploading = reduceJob(IDLE, { type: 'start' })
    expect(reduceJob(uploading, { type: 'refused', kind: 'quota', scope: 'global' })).toEqual({ phase: 'quota', scope: 'global' })
    expect(reduceJob(uploading, { type: 'refused', kind: 'offline' })).toEqual({ phase: 'offline', jobId: null, deleteKey: null })
    expect(reduceJob(uploading, { type: 'refused', kind: 'unavailable' })).toEqual({ phase: 'failed', reason: 'unavailable' })
    expect(reduceJob(uploading, { type: 'refused', kind: 'busy' })).toEqual({ phase: 'failed', reason: 'busy' })
  })
  test('timeout after the limit, not before', () => {
    const base = fold([{ type: 'start' }, accepted(1000)])
    expect(reduceJob(base, { type: 'tick', now: 1000 + JOB_TIMEOUT_MS - 1 })).toBe(base)
    expect(reduceJob(base, { type: 'tick', now: 1000 + JOB_TIMEOUT_MS })).toEqual({ phase: 'timeout', jobId: 'job-1', deleteKey })
  })
  test('offline only after several failed polls in a row; a good poll resets the count', () => {
    let state = fold([{ type: 'start' }, accepted()])
    for (let i = 0; i < MAX_POLL_FAILURES - 1; i++) state = reduceJob(state, { type: 'poll-failed', kind: 'offline' })
    expect(state.phase).toBe('pending')
    state = reduceJob(state, { type: 'polled', job: pendingJob })
    for (let i = 0; i < MAX_POLL_FAILURES - 1; i++) state = reduceJob(state, { type: 'poll-failed', kind: 'offline' })
    expect(state.phase).toBe('pending')
    state = reduceJob(state, { type: 'poll-failed', kind: 'offline' })
    expect(state).toEqual({ phase: 'offline', jobId: 'job-1', deleteKey })
  })
  test('a server error that repeats is a failure; a vanished job fails at once', () => {
    let state = fold([{ type: 'start' }, accepted()])
    for (let i = 0; i < MAX_POLL_FAILURES; i++) state = reduceJob(state, { type: 'poll-failed', kind: 'error' })
    expect(state).toEqual({ phase: 'failed', reason: 'error' })
    expect(reduceJob(fold([{ type: 'start' }, accepted()]), { type: 'poll-failed', kind: 'gone' })).toEqual({ phase: 'failed', reason: 'gone' })
  })
  test('resume restarts the clock on the same job from timeout or offline, and from nothing else', () => {
    const timeout = fold([{ type: 'start' }, accepted(0), { type: 'tick', now: JOB_TIMEOUT_MS }])
    expect(reduceJob(timeout, { type: 'resume', now: 90_000 })).toEqual({ phase: 'pending', jobId: 'job-1', deleteKey, startedAt: 90_000, failures: 0 })
    const uploadOffline: JobState = { phase: 'offline', jobId: null, deleteKey: null }
    expect(reduceJob(uploadOffline, { type: 'resume', now: 1 })).toBe(uploadOffline)
    expect(reduceJob(IDLE, { type: 'resume', now: 1 })).toBe(IDLE)
  })
  test('events out of order do nothing; cancel and reset go idle', () => {
    expect(reduceJob(IDLE, accepted())).toBe(IDLE)
    expect(reduceJob(IDLE, { type: 'polled', job: readyJob })).toBe(IDLE)
    expect(reduceJob(IDLE, { type: 'tick', now: 10 ** 9 })).toBe(IDLE)
    expect(fold([{ type: 'start' }, accepted(), { type: 'cancel' }])).toBe(IDLE)
    expect(fold([{ type: 'start' }, accepted(), { type: 'polled', job: readyJob }, { type: 'reset' }])).toBe(IDLE)
  })
  test('settled means neither uploading nor pending', () => {
    expect(isSettled({ phase: 'uploading' })).toBe(false)
    expect(isSettled(IDLE)).toBe(true)
    expect(isSettled({ phase: 'quota', scope: 'user' })).toBe(true)
  })
})

/** A fake network and clock: `sleep` advances time, answers come from scripts. */
function fakeDeps(script: { upload?: UploadResult; polls?: JobResult[]; online?: boolean }) {
  const clock = { now: 0 }
  const calls = { upload: 0, fetchJob: 0, sleeps: [] as number[] }
  const polls = [...(script.polls ?? [])]
  const deps: RunnerDeps = {
    upload: async () => {
      calls.upload += 1
      return script.upload ?? { ok: true, jobId: 'job-1', deleteKey }
    },
    fetchJob: async () => {
      calls.fetchJob += 1
      return polls.shift() ?? { ok: true, job: pendingJob }
    },
    sleep: async (ms) => {
      calls.sleeps.push(ms)
      clock.now += ms
    },
    now: () => clock.now,
    online: () => script.online ?? true,
  }
  return { deps, calls, clock }
}

const ready = toggleTick(toggleTick(NO_CONSENT, 'photo', true), 'age', true)
const image = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })
const signal = new AbortController().signal

describe('startGeneration', () => {
  test('without consent nothing is sent: no upload, no poll', async () => {
    const { deps, calls } = fakeDeps({})
    for (const ticks of [NO_CONSENT, toggleTick(NO_CONSENT, 'photo', true), toggleTick(NO_CONSENT, 'age', true)]) {
      const seen: JobState[] = []
      const result = await startGeneration({ image, ticks, ageAlreadyAffirmed: false }, deps, signal, (s) => seen.push(s))
      expect(consentReady(ticks, false)).toBe(false)
      expect(result).toEqual({ started: false, state: IDLE })
      expect(seen).toEqual([])
    }
    expect(calls).toEqual({ upload: 0, fetchJob: 0, sleeps: [] })
  })
  test('an earlier 18+ answer does not replace the photo consent', async () => {
    const { deps, calls } = fakeDeps({})
    const result = await startGeneration({ image, ticks: NO_CONSENT, ageAlreadyAffirmed: true }, deps, signal, () => {})
    expect(result.started).toBe(false)
    expect(calls.upload).toBe(0)
  })
  test('with consent: upload, poll until ready', async () => {
    const { deps, calls } = fakeDeps({ polls: [{ ok: true, job: pendingJob }, { ok: true, job: readyJob }] })
    const seen: string[] = []
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, (s) => seen.push(s.phase))
    expect(result).toEqual({ started: true, state: { phase: 'ready', avatarId, deleteKey } })
    expect(calls.upload).toBe(1)
    expect(calls.fetchJob).toBe(2)
    expect(calls.sleeps).toEqual([POLL_INTERVAL_MS, POLL_INTERVAL_MS])
    expect(seen).toEqual(['uploading', 'pending', 'ready'])
  })
  test('age affirmed earlier plus the photo tick is enough', async () => {
    const { deps } = fakeDeps({ polls: [{ ok: true, job: readyJob }] })
    const result = await startGeneration({ image, ticks: toggleTick(NO_CONSENT, 'photo', true), ageAlreadyAffirmed: true }, deps, signal, () => {})
    expect(result.state.phase).toBe('ready')
  })
  test('the provider failing is failed', async () => {
    const { deps } = fakeDeps({ polls: [{ ok: true, job: failedJob }] })
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state).toEqual({ phase: 'failed', reason: 'failed' })
  })
  test('the sixth try of the day is quota and never polls', async () => {
    const { deps, calls } = fakeDeps({ upload: { ok: false, kind: 'quota', scope: 'user' } })
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state).toEqual({ phase: 'quota', scope: 'user' })
    expect(calls.fetchJob).toBe(0)
  })
  test('offline before sending: no upload at all', async () => {
    const { deps, calls } = fakeDeps({ online: false })
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state).toEqual({ phase: 'offline', jobId: null, deleteKey: null })
    expect(calls.upload).toBe(0)
  })
  test('the upload failing on the network is offline', async () => {
    const { deps } = fakeDeps({ upload: { ok: false, kind: 'offline' } })
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state.phase).toBe('offline')
  })
  test('a server that disagrees about consent is a plain failure, never a silent retry', async () => {
    const { deps, calls } = fakeDeps({ upload: { ok: false, kind: 'consent' } })
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state).toEqual({ phase: 'failed', reason: 'invalid' })
    expect(calls.upload).toBe(1)
  })
  test('a job that never finishes times out on the fake clock', async () => {
    const { deps, calls, clock } = fakeDeps({})
    const result = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(result.state).toEqual({ phase: 'timeout', jobId: 'job-1', deleteKey })
    expect(clock.now).toBeGreaterThanOrEqual(JOB_TIMEOUT_MS)
    expect(calls.fetchJob).toBe(Math.ceil(JOB_TIMEOUT_MS / POLL_INTERVAL_MS))
  })
  test('the network dropping while waiting is offline, and resume picks the same job up', async () => {
    const down: JobResult = { ok: false, kind: 'offline' }
    const { deps } = fakeDeps({ polls: [down, down, down, { ok: true, job: readyJob }] })
    const first = await startGeneration({ image, ticks: ready, ageAlreadyAffirmed: false }, deps, signal, () => {})
    expect(first.state).toEqual({ phase: 'offline', jobId: 'job-1', deleteKey })
    const resumed = await resumeGeneration(first.state, deps, signal, () => {})
    expect(resumed).toEqual({ phase: 'ready', avatarId, deleteKey })
  })
  test('resume from a state with nothing to resume does nothing', async () => {
    const { deps, calls } = fakeDeps({})
    const offlineBeforeSend: JobState = { phase: 'offline', jobId: null, deleteKey: null }
    expect(await resumeGeneration(offlineBeforeSend, deps, signal, () => {})).toBe(offlineBeforeSend)
    expect(calls.fetchJob).toBe(0)
  })
  test('cancel stops polling and reports nothing after the abort', async () => {
    const controller = new AbortController()
    const { deps, calls } = fakeDeps({})
    const seen: string[] = []
    const baseSleep = deps.sleep
    deps.sleep = async (ms, s) => {
      await baseSleep(ms, s)
      if (calls.sleeps.length === 2) controller.abort()
    }
    const pending = reduceJob(reduceJob(IDLE, { type: 'start' }), accepted())
    await pollUntilSettled(pending, deps, controller.signal, (s) => seen.push(s.phase))
    expect(calls.fetchJob).toBe(1)
    expect(seen).not.toContain('timeout')
  })
})
