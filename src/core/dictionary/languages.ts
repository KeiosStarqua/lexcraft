/**
 * Languages the UI can list. Real word lists (F2), sources and licensing are
 * Open (DESIGN.md). Only `DEMO_LANGUAGES` have letter tables for the bag.
 */
export type LanguageCode = string

export interface LanguageInfo {
  readonly code: LanguageCode
  readonly label: string
  readonly nativeLabel: string
}

export const LANGUAGES: readonly LanguageInfo[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
]

export const DEFAULT_LANGUAGE: LanguageCode = 'en'

export function isLanguageCode(code: string): boolean {
  return LANGUAGES.some((language) => language.code === code)
}

/** DESIGN.md (Locked): bag and dictionary support in the demo is en + vi. */
export const DEMO_LANGUAGES: readonly LanguageCode[] = ['en', 'vi']

export function isDemoLanguage(code: string): boolean {
  return DEMO_LANGUAGES.includes(code)
}
