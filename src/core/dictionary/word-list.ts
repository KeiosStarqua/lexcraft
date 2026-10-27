import {
  createStubDictionary,
  createUnionDictionary,
  normalizeWord,
  stripTones,
  type Dictionary,
} from './dictionary'
import { isDemoLanguage, type LanguageCode } from './languages'

/** Raised for language codes that have no real word list (everything but en and vi). */
export class UnsupportedLanguageError extends Error {
  readonly language: LanguageCode

  constructor(language: LanguageCode) {
    super(`No dictionary for language "${language}". The demo supports en and vi.`)
    this.name = 'UnsupportedLanguageError'
    this.language = language
  }
}

/** Raised when the word list of a supported language cannot be read. */
export class DictionaryLoadError extends Error {
  readonly language: LanguageCode

  constructor(language: LanguageCode, cause: unknown) {
    super(`Could not load the "${language}" dictionary`, { cause })
    this.name = 'DictionaryLoadError'
    this.language = language
  }
}

/**
 * Port that supplies the raw word-list text of a language (one word per line).
 * The app provides a `fetch` adapter, tests provide a file reader; the core
 * itself never touches the network or the file system.
 */
export type WordListSource = (language: LanguageCode) => Promise<string>

/** Lines of a word-list file: trimmed, blank lines and `#` comments skipped. */
export function parseWordList(text: string): string[] {
  const words: string[] = []
  for (const line of text.split('\n')) {
    const word = line.trim()
    if (word !== '' && !word.startsWith('#')) words.push(word)
  }
  return words
}

/**
 * Lookup key of a word for a language, always built from the shared
 * normalization helpers: `en` is uppercase A–Z, `vi` is NFC uppercase with
 * the tones stripped (Vietnamese tiles are toneless). Returns `undefined` for
 * words that can never be in that language's list.
 */
function lookupKey(word: string, language: LanguageCode): string | undefined {
  if (language === 'en') {
    // English tiles are plain A–Z. Without this guard a Vietnamese word such
    // as "ĂN" would fold to "AN" and pass the English list in a mixed game.
    return /^[A-Za-z]+$/.test(word) ? normalizeWord(word, 'en') : undefined
  }
  const key = stripTones(normalizeWord(word, language))
  return /^\p{L}+$/u.test(key) ? key : undefined
}

/** Builds a case-insensitive Dictionary of `language` from a list of words. */
export function createWordListDictionary(language: LanguageCode, words: Iterable<string>): Dictionary {
  const keys = new Set<string>()
  for (const word of words) {
    const key = lookupKey(word, language)
    if (key !== undefined) keys.add(key)
  }
  return {
    has(word) {
      const key = lookupKey(word, language)
      return key !== undefined && keys.has(key)
    },
  }
}

/** Synchronous dictionary of an en or vi word-list text. */
export function createLanguageDictionary(language: LanguageCode, text: string): Dictionary {
  if (!isDemoLanguage(language)) throw new UnsupportedLanguageError(language)
  return createWordListDictionary(language, parseWordList(text))
}

/** Loads the real dictionary of an en or vi word list through `source`. */
export async function loadDictionary(language: LanguageCode, source: WordListSource): Promise<Dictionary> {
  if (!isDemoLanguage(language)) throw new UnsupportedLanguageError(language)
  let text: string
  try {
    text = await source(language)
  } catch (error) {
    throw new DictionaryLoadError(language, error)
  }
  return createLanguageDictionary(language, text)
}

export interface GameDictionary {
  /** OR over the selected languages; failed languages are served by the stub. */
  readonly dictionary: Dictionary
  /** Languages whose word list could not be loaded and fell back to the stub. */
  readonly failed: readonly LanguageCode[]
}

/**
 * Dictionary for a game: the OR of the real dictionaries of `languages`.
 * An unsupported language throws `UnsupportedLanguageError`. A supported
 * language whose list cannot be read falls back to the permissive stub and is
 * reported in `failed`, so a broken download does not block a game.
 */
export async function loadGameDictionary(
  languages: readonly LanguageCode[],
  source: WordListSource,
): Promise<GameDictionary> {
  const unsupported = languages.find((language) => !isDemoLanguage(language))
  if (unsupported !== undefined) throw new UnsupportedLanguageError(unsupported)

  const failed: LanguageCode[] = []
  const dictionaries = await Promise.all(
    [...new Set(languages)].map(async (language) => {
      try {
        return await loadDictionary(language, source)
      } catch (error) {
        if (!(error instanceof DictionaryLoadError)) throw error
        failed.push(language)
        return createStubDictionary()
      }
    }),
  )
  return { dictionary: createUnionDictionary(dictionaries), failed }
}
