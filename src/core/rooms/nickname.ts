import { MAX_NICKNAME_LENGTH } from './constants'

/**
 * Trims, NFC-normalizes, drops control/format characters, collapses spaces and
 * caps the length (by code points). Returns `null` when nothing is left.
 */
export function sanitizeNickname(input: string): string | null {
  const cleaned = input
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
  const capped = Array.from(cleaned).slice(0, MAX_NICKNAME_LENGTH).join('').trim()
  return capped.length > 0 ? capped : null
}

const key = (nickname: string): string => nickname.toLowerCase()

/** Makes `nickname` unique (case-insensitive) among `taken` by adding " 2", " 3", ... */
export function uniqueNickname(nickname: string, taken: readonly string[]): string {
  const used = new Set(taken.map(key))
  if (!used.has(key(nickname))) return nickname
  for (let n = 2; ; n += 1) {
    const suffix = ` ${n}`
    const base = Array.from(nickname)
      .slice(0, MAX_NICKNAME_LENGTH - suffix.length)
      .join('')
      .trimEnd()
    const candidate = `${base}${suffix}`
    if (!used.has(key(candidate))) return candidate
  }
}
