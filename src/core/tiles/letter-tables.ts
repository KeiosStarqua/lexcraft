import type { LanguageCode } from '../dictionary'

/** A single uppercase letter (NFC), one tile. */
export type Letter = string

/** Number of copies of each letter in the bag for one language. */
export type FrequencyTable = Readonly<Record<Letter, number>>

/**
 * DESIGN.md (Locked): letters have no point values; the bag is drawn by these
 * frequency tables. Derived from general letter frequency, rounded to a bag of
 * about 100 letters; not copied from any other game.
 */
export const EN_FREQUENCIES: FrequencyTable = {
  E: 13, T: 9, A: 8, O: 8, I: 7, N: 7, S: 6, H: 6, R: 6, D: 4, L: 4, C: 3, U: 3,
  M: 2, W: 2, F: 2, G: 2, Y: 2, P: 2, B: 2, V: 1, K: 1, J: 1, X: 1, Q: 1, Z: 1,
}

/**
 * Vietnamese tiles are the 29 toneless letters. Tone marks are not tiles; a
 * vi dictionary matches words tone-insensitively. Counts favour the letters
 * of common syllable shapes (n, h, g, c, t, i, a, u, o).
 */
export const VI_FREQUENCIES: FrequencyTable = {
  A: 9, Ă: 2, Â: 2, B: 2, C: 5, D: 3, Đ: 3, E: 4, Ê: 2, G: 4, H: 6, I: 6, K: 2, L: 3,
  M: 3, N: 9, O: 5, Ô: 3, Ơ: 2, P: 1, Q: 1, R: 2, S: 2, T: 6, U: 5, Ư: 2, V: 2, X: 1, Y: 3,
}

const TABLES: Readonly<Record<LanguageCode, FrequencyTable>> = {
  en: EN_FREQUENCIES,
  vi: VI_FREQUENCIES,
}

export function getFrequencyTable(language: LanguageCode): FrequencyTable | undefined {
  return TABLES[language]
}

export function hasFrequencyTable(language: LanguageCode): boolean {
  return getFrequencyTable(language) !== undefined
}

export function tableTotal(table: FrequencyTable): number {
  return Object.values(table).reduce((sum, count) => sum + count, 0)
}

/** Merges tables by summing counts per letter (used for multi-language games). */
export function mergeFrequencyTables(tables: readonly FrequencyTable[]): FrequencyTable {
  const merged: Record<Letter, number> = {}
  for (const table of tables) {
    for (const [letter, count] of Object.entries(table)) {
      merged[letter] = (merged[letter] ?? 0) + count
    }
  }
  return merged
}
