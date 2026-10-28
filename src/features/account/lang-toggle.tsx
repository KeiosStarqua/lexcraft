import { Translate } from '@phosphor-icons/react'
import { Button } from '@/shared/ui/button'
import { copyFor } from './copy'
import type { Lang } from './lang'

/** Switches the account copy between Vietnamese and English (remembered on the device). */
export function LangToggle({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  const copy = copyFor(lang)
  return (
    <Button
      type="button"
      variant="ghost"
      className="self-start"
      aria-label={copy.switchLangLabel}
      lang={lang === 'vi' ? 'en' : 'vi'}
      onClick={() => onChange(lang === 'vi' ? 'en' : 'vi')}
    >
      <Translate aria-hidden size={20} />
      {copy.switchLang}
    </Button>
  )
}
