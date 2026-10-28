import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { fetchAccountConfig, fetchSession, type SessionResult } from './account-api'
import { deriveSessionState, type SessionState } from './session-state'

export const sessionQueryKey = ['account', 'session'] as const
export const accountConfigQueryKey = ['account', 'config'] as const

const SESSION_STALE_MS = 30_000
const CONFIG_STALE_MS = 5 * 60_000

export const sessionQueryOptions = queryOptions({
  queryKey: sessionQueryKey,
  queryFn: ({ signal }) => fetchSession(fetch, signal),
  staleTime: SESSION_STALE_MS,
  refetchOnWindowFocus: true,
  retry: false,
})

export const accountConfigQueryOptions = queryOptions({
  queryKey: accountConfigQueryKey,
  queryFn: ({ signal }) => fetchAccountConfig(fetch, signal),
  staleTime: CONFIG_STALE_MS,
  retry: false,
})

/** The visitor: loading, guest (service up or down) or signed in. A down service is a guest, never an error. */
export function useSession(): SessionState {
  const query = useQuery(sessionQueryOptions)
  return deriveSessionState({ isPending: query.isPending, data: query.data })
}

/** What the account service offers (`google`, `avatarGeneration`); `null` while loading or when the service is down. */
export function useAccountConfig() {
  const query = useQuery(accountConfigQueryOptions)
  return query.data ?? null
}

/** Sets the session without a round trip (after sign-in with the dev route, sign-out, delete or a nickname save). */
export function useSetSession(): (result: SessionResult) => void {
  const queryClient = useQueryClient()
  return useCallback((result) => void queryClient.setQueryData(sessionQueryKey, result), [queryClient])
}
