import { queryOptions } from '@tanstack/react-query'
import { loadGameDictionary, type LanguageCode } from '@/core'
import { fetchWordList } from './fetch-word-list'

/**
 * The dictionary of a game: real en/vi word lists, ORed. Cached for the
 * session (the router's default staleTime is Infinity), so the lists are
 * parsed once. `failed` lists languages that fell back to the stub.
 */
export function gameDictionaryQueryOptions(languages: readonly LanguageCode[]) {
  const key = [...new Set(languages)].sort()
  return queryOptions({
    queryKey: ['dictionary', 'game', key],
    queryFn: () => loadGameDictionary(key, fetchWordList),
    retry: false,
  })
}
