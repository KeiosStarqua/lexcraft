import { join } from 'node:path'
import {
  createUnionDictionary,
  loadDictionary,
  type Dictionary,
  type LanguageCode,
  type WordListSource,
} from '@/core'

/**
 * Word lists for the rooms server. The core never reads files; this is the
 * `WordListSource` adapter over a directory (`DICTIONARY_DIR`) plus a per-language cache.
 *
 * A list that cannot be loaded is an error: there is deliberately no fallback
 * to the permissive stub, so every phone in a room validates the same words.
 */

/** Reads `<dir>/<language>.txt`. */
export function createFsWordListSource(dir: string): WordListSource {
  return (language) => Bun.file(join(dir, `${language}.txt`)).text()
}

export interface DictionaryStore {
  /** Loads every language once (cached). Rejects with `DictionaryLoadError` / `UnsupportedLanguageError`. */
  ensure(languages: readonly LanguageCode[]): Promise<void>
  /** The OR of the loaded dictionaries, or `null` when one of them is not loaded yet. */
  dictionaryFor(languages: readonly LanguageCode[]): Dictionary | null
}

export function createDictionaryStore(source: WordListSource): DictionaryStore {
  const loaded = new Map<LanguageCode, Dictionary>()
  const loading = new Map<LanguageCode, Promise<Dictionary>>()

  function load(language: LanguageCode): Promise<Dictionary> {
    const known = loaded.get(language)
    if (known) return Promise.resolve(known)
    let pending = loading.get(language)
    if (!pending) {
      pending = loadDictionary(language, source).then(
        (dictionary) => {
          loaded.set(language, dictionary)
          loading.delete(language)
          return dictionary
        },
        (error: unknown) => {
          loading.delete(language) // failures are not cached: the next create retries
          throw error
        },
      )
      loading.set(language, pending)
    }
    return pending
  }

  return {
    async ensure(languages) {
      await Promise.all([...new Set(languages)].map(load))
    },
    dictionaryFor(languages) {
      const unique = [...new Set(languages)]
      if (unique.length === 0) return null
      const dictionaries: Dictionary[] = []
      for (const language of unique) {
        const dictionary = loaded.get(language)
        if (!dictionary) return null
        dictionaries.push(dictionary)
      }
      return createUnionDictionary(dictionaries)
    },
  }
}
