import { consentReady, type ConsentTicks } from './consent'
import { fetchAvatarJob, uploadSelfie, type JobResult, type UploadResult } from './avatar-api'
import { POLL_INTERVAL_MS, isSettled, reduceJob, type JobEvent, type JobState } from './job'

/**
 * Drives `reduceJob` with the real (or fake) network. Everything it touches is
 * injected, so the tests run it with a fake clock and scripted answers.
 */

export interface RunnerDeps {
  upload(image: Blob, signal: AbortSignal): Promise<UploadResult>
  fetchJob(jobId: string, signal: AbortSignal): Promise<JobResult>
  /** Resolves after `ms`, or immediately when `signal` aborts. */
  sleep(ms: number, signal: AbortSignal): Promise<void>
  now(): number
  /** `navigator.onLine`; `false` skips the upload and says offline. */
  online(): boolean
}

export interface StartInput {
  image: Blob
  ticks: ConsentTicks
  ageAlreadyAffirmed: boolean
}

type Listener = (state: JobState) => void

/** Applies an event and tells the listener; the returned state is the new one. */
function stepper(initial: JobState, listener: Listener): { get(): JobState; apply(event: JobEvent): JobState } {
  let state = initial
  return {
    get: () => state,
    apply(event) {
      const next = reduceJob(state, event)
      if (next !== state) {
        state = next
        listener(state)
      }
      return state
    },
  }
}

/**
 * Polls a pending job until it settles, the wait times out or `signal` aborts.
 * The state to continue from is `pending` (from an accepted upload or a resume).
 */
export async function pollUntilSettled(
  initial: JobState,
  deps: RunnerDeps,
  signal: AbortSignal,
  onState: Listener,
): Promise<JobState> {
  const machine = stepper(initial, onState)
  while (!signal.aborted) {
    const current = machine.get()
    if (current.phase !== 'pending') break
    await deps.sleep(POLL_INTERVAL_MS, signal)
    if (signal.aborted) break
    const result = await deps.fetchJob(current.jobId, signal)
    if (signal.aborted) break
    if (result.ok) machine.apply({ type: 'polled', job: result.job })
    else machine.apply({ type: 'poll-failed', kind: result.kind })
    machine.apply({ type: 'tick', now: deps.now() })
  }
  return machine.get()
}

/**
 * Consent gating: without both ticks (the age may have been affirmed earlier)
 * nothing is sent and `started` is `false`. Otherwise it uploads, then polls.
 */
export async function startGeneration(
  input: StartInput,
  deps: RunnerDeps,
  signal: AbortSignal,
  onState: Listener,
): Promise<{ started: boolean; state: JobState }> {
  if (!consentReady(input.ticks, input.ageAlreadyAffirmed)) return { started: false, state: { phase: 'idle' } }
  const machine = stepper({ phase: 'idle' }, onState)
  machine.apply({ type: 'start' })
  if (!deps.online()) {
    machine.apply({ type: 'refused', kind: 'offline' })
    return { started: true, state: machine.get() }
  }
  const upload = await deps.upload(input.image, signal)
  if (signal.aborted) return { started: true, state: machine.get() }
  if (upload.ok) {
    machine.apply({ type: 'accepted', jobId: upload.jobId, deleteKey: upload.deleteKey, now: deps.now() })
  } else if (upload.kind === 'quota') {
    machine.apply({ type: 'refused', kind: 'quota', scope: upload.scope })
  } else if (upload.kind === 'offline') {
    machine.apply({ type: 'refused', kind: 'offline' })
  } else {
    // 'consent' means the server disagrees with the client: show a plain failure, never retry silently.
    machine.apply({ type: 'refused', kind: upload.kind === 'consent' ? 'invalid' : upload.kind })
  }
  const settled = await pollUntilSettled(machine.get(), deps, signal, onState)
  return { started: true, state: settled }
}

/** "Check again" after a timeout or a lost connection: same job, fresh clock. */
export async function resumeGeneration(
  state: JobState,
  deps: RunnerDeps,
  signal: AbortSignal,
  onState: Listener,
): Promise<JobState> {
  const resumed = reduceJob(state, { type: 'resume', now: deps.now() })
  if (resumed === state || isSettled(resumed)) return state
  onState(resumed)
  return pollUntilSettled(resumed, deps, signal, onState)
}

/** The real `sleep`: resolves after `ms`, or at once when `signal` aborts. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

/** The browser wiring of the runner. */
export const browserRunnerDeps: RunnerDeps = {
  upload: (image, signal) => uploadSelfie(image, fetch, signal),
  fetchJob: (jobId, signal) => fetchAvatarJob(jobId, fetch, signal),
  sleep: abortableSleep,
  now: () => Date.now(),
  online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
}
