import type { LanguageCode } from '../dictionary'
import {
  getFrequencyTable,
  mergeFrequencyTables,
  type FrequencyTable,
  type Letter,
} from './letter-tables'
import { shuffle, type Random } from './random'

/** DESIGN.md (Locked): each player holds a rack of 7 letters. */
export const RACK_SIZE = 7

/** Builds a shuffled bag from one frequency table. */
export function createBagFromTable(table: FrequencyTable, random: Random): Letter[] {
  const letters: Letter[] = []
  for (const [letter, count] of Object.entries(table)) {
    for (let i = 0; i < count; i += 1) letters.push(letter)
  }
  return shuffle(letters, random)
}

/**
 * Builds the shared bag for a game: the frequency tables of all chosen
 * languages are summed. Throws for a language without a table.
 */
export function createBag(languages: readonly LanguageCode[], random: Random): Letter[] {
  const tables = languages.map((language) => {
    const table = getFrequencyTable(language)
    if (!table) throw new Error(`No letter table for language "${language}"`)
    return table
  })
  return createBagFromTable(mergeFrequencyTables(tables), random)
}

/** Takes up to `count` letters from the bag; returns them and the rest. */
export function drawLetters(
  bag: readonly Letter[],
  count: number,
): { drawn: Letter[]; bag: Letter[] } {
  const n = Math.max(0, Math.min(count, bag.length))
  return { drawn: bag.slice(bag.length - n), bag: bag.slice(0, bag.length - n) }
}

/**
 * Removes one copy of each letter from the rack. Returns null when the rack
 * does not hold all of them.
 */
export function removeLetters(
  rack: readonly Letter[],
  letters: readonly Letter[],
): Letter[] | null {
  const result = rack.slice()
  for (const letter of letters) {
    const index = result.indexOf(letter)
    if (index < 0) return null
    result.splice(index, 1)
  }
  return result
}
