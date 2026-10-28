/**
 * Rule pack ids. The order is part of share payload v2 (the pack byte is the
 * index here), so it is append-only: never reorder or insert.
 * `scrabble-like` is an internal pack name only; it is never Lexcraft branding.
 */
export const PACK_IDS = ['lexcraft', 'crossword', 'scrabble-like'] as const

export type PackId = (typeof PACK_IDS)[number]

export const DEFAULT_PACK_ID: PackId = 'lexcraft'

export function isPackId(value: unknown): value is PackId {
  return typeof value === 'string' && (PACK_IDS as readonly string[]).includes(value)
}
