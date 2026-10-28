import { useCallback, useSyncExternalStore } from 'react'

export type Lang = 'vi' | 'en'

export const LANG_KEY = 'lexcraft.account.lang'

/** Vietnamese for any `vi*` browser language, English otherwise; a saved choice wins. */
export function pickLang(saved: string | null, browserLanguages: readonly string[]): Lang {
  if (saved === 'vi' || saved === 'en') return saved
  return browserLanguages.some((tag) => tag.toLowerCase().startsWith('vi')) ? 'vi' : 'en'
}

const listeners = new Set<() => void>()

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(LANG_KEY)
  } catch {
    return null
  }
}

function snapshot(): Lang {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language ?? 'en']
  return pickLang(readSaved(), languages)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** The copy language of the account screens, with a setter that remembers the choice (server render: English). */
export function useLang(): readonly [Lang, (lang: Lang) => void] {
  const lang = useSyncExternalStore(subscribe, snapshot, () => 'en' as Lang)
  const setLang = useCallback((next: Lang) => {
    try {
      window.localStorage.setItem(LANG_KEY, next)
    } catch {
      // Private mode: the choice lasts only until reload.
    }
    for (const listener of listeners) listener()
  }, [])
  return [lang, setLang]
}
