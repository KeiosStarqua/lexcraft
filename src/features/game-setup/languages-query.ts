import { queryOptions } from '@tanstack/react-query'
import { isDemoLanguage, LANGUAGES, type LanguageInfo } from '@/core'

/**
 * Languages offered on New Game: only those with a real word list (en, vi).
 * Async so a downloaded language pack could replace it without touching callers.
 */
async function fetchLanguages(): Promise<readonly LanguageInfo[]> {
  return LANGUAGES.filter((language) => isDemoLanguage(language.code))
}

export const languagesQueryOptions = queryOptions({
  queryKey: ['dictionary', 'languages'],
  queryFn: fetchLanguages,
})
