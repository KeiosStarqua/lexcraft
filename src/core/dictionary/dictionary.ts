import type { LanguageCode } from './languages'

/**
 * Word lookup contract. Real word lists are built in `word-list.ts`; the rules
 * engine only depends on this interface. Lookups are case-insensitive.
 */
export interface Dictionary {
  has(word: string): boolean
}

/**
 * Normalizes a word for lookup.
 * - `en`: uppercase A–Z (diacritics stripped).
 * - `vi`: NFC, uppercased with the Vietnamese locale. Tone marks are kept, so
 *   a tone-insensitive index must strip them itself (see `stripTones`).
 * - other codes: NFC, uppercased.
 */
export function normalizeWord(word: string, language: LanguageCode): string {
  if (language === 'en') {
    return word.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  }
  if (language === 'vi') return word.normalize('NFC').toLocaleUpperCase('vi')
  return word.normalize('NFC').toUpperCase()
}

/** Tone marks: grave, acute, tilde, hook above, dot below. */
const TONE_MARKS = /[\u0300\u0301\u0303\u0309\u0323]/gu

/**
 * Removes Vietnamese tone marks but keeps letter modifiers (ă â ê ô ơ ư đ).
 * Vietnamese tiles are toneless base letters, so a vi dictionary must match
 * words tone-insensitively.
 */
export function stripTones(word: string): string {
  return word.normalize('NFD').replace(TONE_MARKS, '').normalize('NFC')
}

/** Test dictionary: accepts any alphabetic word of at least 2 letters. */
export function createStubDictionary(): Dictionary {
  return {
    has(word) {
      return /^\p{L}{2,}$/u.test(word.normalize('NFC'))
    },
  }
}

/** A word is valid when any of the given dictionaries has it (OR). */
export function createUnionDictionary(dictionaries: readonly Dictionary[]): Dictionary {
  return { has: (word) => dictionaries.some((dictionary) => dictionary.has(word)) }
}
