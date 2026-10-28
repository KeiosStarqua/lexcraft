import type { AvatarUploadMime } from '@/core'

/**
 * The provider port of the avatar service (plan V1). An adapter turns one
 * selfie into one stylised image. The service owns everything around it:
 * consent, quotas, the timeout, the image pipeline and storage. An adapter
 * must not store, log or retry anything: a retry could bill twice.
 */

export interface StylizeInput {
  /** The selfie exactly as uploaded (already checked: mime, magic bytes, size). */
  readonly bytes: Uint8Array
  readonly mime: AvatarUploadMime
}

export interface StylizeOutput {
  /** One image, JPEG/PNG/WebP. The service re-encodes it; this is never stored as is. */
  readonly bytes: Uint8Array
}

/** Why a call produced no avatar. Messages never carry provider text, request text or selfie bytes. */
export type StylizeFailureReason = 'blocked' | 'bad-response' | 'http' | 'network' | 'timeout' | 'unavailable'

export class StylizeError extends Error {
  readonly reason: StylizeFailureReason
  /** HTTP status of the provider answer, when there was one. */
  readonly status: number | null

  constructor(reason: StylizeFailureReason, status: number | null = null) {
    super(`stylize ${reason}`)
    this.name = 'StylizeError'
    this.reason = reason
    this.status = status
  }
}

export interface AvatarStylizer {
  /** Short stable name for logs (`gemini`, `fake`). */
  readonly name: string
  /** Rejects with `StylizeError` (or any error: the service treats it as a failed job). Honour `signal`. */
  stylize(input: StylizeInput, signal: AbortSignal): Promise<StylizeOutput>
}

/** Hard time limit of one provider call (research section 5). */
export const PROVIDER_TIMEOUT_MS = 45_000
