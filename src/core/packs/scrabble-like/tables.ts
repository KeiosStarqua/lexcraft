import type { LanguageCode } from '../../dictionary'
import { VI_FREQUENCIES, shuffle, type Letter, type Random } from '../../tiles'
import type { Tile } from '../../schema/tile'

/**
 * Tile tables of the Scrabble-like pack: distribution and per-letter points.
 * Pack data (plan Q4, Proposed): the Lexcraft pack has no letter values and
 * never reads this file. Numbers live here, not in `core/tiles`.
 */
export interface LetterSpec {
  /** Copies in the bag. */
  readonly count: number
  /** Points the tile is worth (a blank is always 0). */
  readonly value: number
}

export type TileTable = Readonly<Record<Letter, LetterSpec>>

export interface TileSet {
  readonly letters: TileTable
  /** Blank tiles in the bag. */
  readonly blanks: number
  /** Letters + blanks. */
  readonly total: number
}

/** Blanks per language table (plan Q4: 2). */
export const BLANKS_PER_LANGUAGE = 2

/** The face of a blank tile while it sits in a rack or the bag (it has no letter until placed). */
export const BLANK_FACE = ''

const spec = (count: number, value: number): LetterSpec => ({ count, value })

/** English: a classic-style 100-tile distribution (98 letters + 2 blanks) and values (Q4, Proposed). */
export const EN_TILES: TileTable = {
  A: spec(9, 1), B: spec(2, 3), C: spec(2, 3), D: spec(4, 2), E: spec(12, 1), F: spec(2, 4),
  G: spec(3, 2), H: spec(2, 4), I: spec(9, 1), J: spec(1, 8), K: spec(1, 5), L: spec(4, 1),
  M: spec(2, 3), N: spec(6, 1), O: spec(8, 1), P: spec(2, 3), Q: spec(1, 10), R: spec(6, 1),
  S: spec(4, 1), T: spec(6, 1), U: spec(4, 1), V: spec(2, 4), W: spec(2, 4), X: spec(1, 8),
  Y: spec(2, 4), Z: spec(1, 10),
}

/**
 * Vietnamese values follow one documented rule on the copies of a letter in
 * the Lexcraft vi frequency table: the rarer the letter, the more it is worth.
 * 8+ copies = 1, 5 to 7 = 2, 3 to 4 = 3, 2 = 4, 1 = 8.
 */
export function viValueForCount(count: number): number {
  if (count >= 8) return 1
  if (count >= 5) return 2
  if (count >= 3) return 3
  if (count === 2) return 4
  return 8
}

export const VI_TILES: TileTable = Object.fromEntries(
  Object.entries(VI_FREQUENCIES).map(([letter, count]) => [letter, spec(count, viValueForCount(count))]),
)

const LANGUAGE_TILES: Readonly<Record<LanguageCode, TileTable>> = { en: EN_TILES, vi: VI_TILES }

/** Letters and blanks of one language table. */
export function tileSetOf(table: TileTable, blanks = BLANKS_PER_LANGUAGE): TileSet {
  const total = Object.values(table).reduce((sum, { count }) => sum + count, 0) + blanks
  return { letters: table, blanks, total }
}

export function hasTileTable(language: LanguageCode): boolean {
  return LANGUAGE_TILES[language] !== undefined
}

/**
 * The tiles of a game: the tables of all chosen languages summed, as in
 * Lexcraft's bag. A letter in several tables keeps the value of the first
 * chosen language that has it, so one letter is always worth one value.
 * Returns `undefined` for a language without a table.
 */
export function buildTileSet(languages: readonly LanguageCode[]): TileSet | undefined {
  const merged: Record<Letter, LetterSpec> = {}
  let blanks = 0
  for (const language of languages) {
    const table = LANGUAGE_TILES[language]
    if (!table) return undefined
    blanks += BLANKS_PER_LANGUAGE
    for (const [letter, { count, value }] of Object.entries(table)) {
      const existing = merged[letter]
      merged[letter] = existing ? spec(existing.count + count, existing.value) : spec(count, value)
    }
  }
  const total = Object.values(merged).reduce((sum, { count }) => sum + count, 0) + blanks
  return { letters: merged, blanks, total }
}

/** Letters a blank may stand for (the table letters, in table order). */
export function alphabetFor(languages: readonly LanguageCode[]): Letter[] {
  return Object.keys(buildTileSet(languages)?.letters ?? {})
}

export function blankTile(): Tile {
  return { letter: BLANK_FACE, blank: true, value: 0 }
}

/** A shuffled bag of tiles for the chosen languages; randomness only from `random`. */
export function createTileBag(languages: readonly LanguageCode[], random: Random): Tile[] {
  const set = buildTileSet(languages)
  if (!set) throw new Error('No tile table for one of the chosen languages')
  const tiles: Tile[] = []
  for (const [letter, { count, value }] of Object.entries(set.letters)) {
    for (let i = 0; i < count; i += 1) tiles.push({ letter, value })
  }
  for (let i = 0; i < set.blanks; i += 1) tiles.push(blankTile())
  return shuffle(tiles, random)
}

