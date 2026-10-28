/** One or two letters for the avatar fallback: first letters of the first two words, upper-cased; `?` for an empty name. */
export function initialsOf(nickname: string): string {
  const words = nickname.normalize('NFC').trim().split(/\s+/u).filter((word) => word !== '')
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? '')
  const text = letters.join('').toLocaleUpperCase()
  return text === '' ? '?' : text
}
