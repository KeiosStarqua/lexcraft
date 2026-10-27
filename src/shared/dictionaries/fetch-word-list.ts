import type { WordListSource } from '@/core'

/**
 * Reads word lists from the static `public/dictionaries/<code>.txt` files.
 * The service worker precaches them, so this also works offline.
 */
export const fetchWordList: WordListSource = async (language) => {
  const response = await fetch(`${import.meta.env.BASE_URL}dictionaries/${language}.txt`)
  if (!response.ok) throw new Error(`HTTP ${response.status} for the ${language} word list`)
  return response.text()
}
