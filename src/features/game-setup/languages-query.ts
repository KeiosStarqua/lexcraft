import { queryOptions } from '@tanstack/react-query'
import { LANGUAGES, type LanguageInfo } from '@/core'

/**
 * Stub for loading the available dictionary languages. It is async on purpose
 * so the real source (bundled or downloaded word lists, Open in DESIGN.md) can
 * replace it without touching callers.
 */
async function fetchLanguages(): Promise<readonly LanguageInfo[]> {
  return LANGUAGES
}

export const languagesQueryOptions = queryOptions({
  queryKey: ['dictionary', 'languages'],
  queryFn: fetchLanguages,
})
