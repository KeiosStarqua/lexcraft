import { useInfiniteQuery } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { MAX_HISTORY_PAGE } from '@/core'
import { fetchMatches, useSetSession } from '@/shared/auth'
import type { Lang } from '../lang'
import { deriveHistoryState } from './history-model'
import { MatchHistoryView } from './match-history-view'

/** Per user, so a different account on the same tab never sees the previous one's rows. */
export const matchesQueryKey = (userId: string) => ['account', 'matches', userId] as const

class SignedOutError extends Error {}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

const useOnline = (): boolean =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )

/** Signed-in history on `/account`: the last 50 matches, then "load more" pages of 50 (`GET /api/account/matches`). */
export function MatchHistory({ lang, userId }: { lang: Lang; userId: string }) {
  const setSession = useSetSession()
  const online = useOnline()
  const query = useInfiniteQuery({
    queryKey: matchesQueryKey(userId),
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const result = await fetchMatches({ before: pageParam, limit: MAX_HISTORY_PAGE }, fetch, signal)
      if (result.kind === 'signed-out') throw new SignedOutError()
      if (result.kind === 'error') throw new Error('matches-unavailable')
      return result.page
    },
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    retry: false,
    staleTime: 30_000,
  })

  // The session ended while the page was open: the page falls back to its guest card.
  const signedOut = query.error instanceof SignedOutError
  useEffect(() => {
    if (signedOut) setSession({ kind: 'guest' })
  }, [signedOut, setSession])

  const state = deriveHistoryState({
    status: query.status,
    fetchStatus: query.fetchStatus,
    pages: query.data?.pages,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    online,
  })

  return (
    <MatchHistoryView
      lang={lang}
      state={state}
      onRetry={() => void query.refetch()}
      onLoadMore={() => void query.fetchNextPage()}
    />
  )
}
