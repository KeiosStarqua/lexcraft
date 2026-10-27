/**
 * Language stubs. Real word lists, sources, formats and licensing are Open
 * (DESIGN.md); this only lets the UI offer a language choice.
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
