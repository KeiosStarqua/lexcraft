import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { AvatarJob, AvatarUploadResponse } from '@/core'
import { renderAvatarPng } from '../render'
import { StylizeError, type AvatarStylizer, type StylizeInput } from '../stylizer'
import type { RunningAccountServer } from '../../server'
import { ORIGIN } from '../../__tests__/helpers'

/** Shared helpers of the avatar tests. No network, no key: providers here are fakes. */

export const LOOK = { background: '#e8a33d', skin: '#f1c9a5', hair: '#2b1b12', shirt: '#2f6b4f', hairStyle: 'short' } as const

/** A believable provider answer: a 512 px cartoon JPEG. */
export async function providerJpeg(size = 512): Promise<Uint8Array> {
  return new Bun.Image(renderAvatarPng(LOOK, size)).jpeg({ quality: 85 }).bytes()
}

export const MARKER = new TextEncoder().encode('SELFIE-MARKER-7f3a9c1e-DO-NOT-STORE-0b5d')

/** JPEG magic, then the marker, then filler: passes the magic-byte check, is never decoded by the service. */
export function selfieWithMarker(extra = 2000): Uint8Array {
  const out = new Uint8Array(3 + MARKER.length + extra)
  out.set([0xff, 0xd8, 0xff])
  out.set(MARKER, 3)
  return out
}

export type Behavior = 'ok' | 'fail' | 'blocked' | 'hang' | 'garbage'

export interface ControlledStylizer extends AvatarStylizer {
  behavior: Behavior
  readonly calls: StylizeInput[]
  /** Resolve every call that is waiting (for `hang`). */
  release(): void
}

/** A fake provider whose behaviour the test switches. Records what it was sent. */
export function controlledStylizer(initial: Behavior = 'ok'): ControlledStylizer {
  const waiting: Array<() => void> = []
  let released = false
  let image: Uint8Array | null = null
  const self: ControlledStylizer = {
    name: 'test',
    behavior: initial,
    calls: [],
    release: () => {
      released = true
      waiting.splice(0).forEach((resolve) => resolve())
    },
    async stylize(input, signal) {
      self.calls.push(input)
      image ??= await providerJpeg()
      switch (self.behavior) {
        case 'ok':
          return { bytes: image }
        case 'fail':
          throw new StylizeError('http', 500)
        case 'blocked':
          throw new StylizeError('blocked')
        case 'garbage':
          return { bytes: new Uint8Array([1, 2, 3, 4]) }
        case 'hang':
          await new Promise<void>((resolve) => {
            if (released) return resolve()
            waiting.push(resolve)
            signal.addEventListener('abort', () => resolve(), { once: true })
          })
          // A provider that ignores the abort and answers late must not matter.
          return { bytes: image }
      }
    },
  }
  return self
}

export interface PostOptions {
  readonly cookie?: string
  readonly bytes?: Uint8Array
  readonly contentType?: string | null
  readonly consent?: string | null
  readonly ip?: string
  readonly origin?: string
}

export async function postAvatar(server: RunningAccountServer, options: PostOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { origin: options.origin ?? ORIGIN }
  if (options.contentType !== null) headers['content-type'] = options.contentType ?? 'image/jpeg'
  if (options.consent !== null) headers['x-selfie-consent'] = options.consent ?? 'v1'
  if (options.cookie) headers.cookie = options.cookie
  if (options.ip) headers['cf-connecting-ip'] = options.ip
  return fetch(`${server.url}/api/account/avatar`, { method: 'POST', headers, body: (options.bytes ?? selfieWithMarker()) as Uint8Array<ArrayBuffer> })
}

export async function upload(server: RunningAccountServer, options: PostOptions = {}): Promise<AvatarUploadResponse> {
  const res = await postAvatar(server, options)
  if (res.status !== 202) throw new Error(`upload answered ${res.status}: ${await res.text()}`)
  return (await res.json()) as AvatarUploadResponse
}

export async function job(server: RunningAccountServer, jobId: string): Promise<AvatarJob> {
  const res = await fetch(`${server.url}/api/account/avatar/jobs/${jobId}`)
  if (res.status !== 200) throw new Error(`job answered ${res.status}`)
  return (await res.json()) as AvatarJob
}

/** Polls until the job leaves `pending`. */
export async function settle(server: RunningAccountServer, jobId: string, timeoutMs = 5000): Promise<AvatarJob> {
  const until = Date.now() + timeoutMs
  for (;;) {
    const current = await job(server, jobId)
    if (current.status !== 'pending') return current
    if (Date.now() > until) throw new Error('job still pending')
    await Bun.sleep(10)
  }
}

/** Every file under `dir` (database, WAL, snapshots), as one list of byte arrays. */
export function allFileBytes(dir: string): Uint8Array[] {
  const out: Uint8Array[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...allFileBytes(path))
    else out.push(new Uint8Array(readFileSync(path)))
  }
  return out
}

export function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  return Buffer.from(haystack).includes(Buffer.from(needle))
}
