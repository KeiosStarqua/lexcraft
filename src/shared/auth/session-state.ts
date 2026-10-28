import type { Profile } from '@/core'
import type { SessionResult } from './account-api'

/**
 * What the UI knows about the visitor. `guest` is the default and never blocks
 * anything; `serviceDown` only lets `/account` explain why sign-in is missing.
 */
export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'guest'; readonly serviceDown: boolean }
  | { readonly status: 'signed-in'; readonly profile: Profile }

/** Pure mapping of the session query to a state (tested). */
export function deriveSessionState(query: { readonly isPending: boolean; readonly data: SessionResult | undefined }): SessionState {
  const { isPending, data } = query
  if (data === undefined) return isPending ? { status: 'loading' } : { status: 'guest', serviceDown: true }
  if (data.kind === 'signed-in') return { status: 'signed-in', profile: data.profile }
  return { status: 'guest', serviceDown: data.kind === 'down' }
}
