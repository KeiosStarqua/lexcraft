import { useLang } from '@/features/account/lang'
import { LangToggle } from '@/features/account/lang-toggle'
import { PageShell } from '@/shared/ui/page-shell'
import { AvatarStudio } from './avatar-studio'
import { avatarCopyFor } from './copy'

/** `/avatar`: the studio for guests and signed-in players. Optional: nothing else needs it. */
export function AvatarPage() {
  const [lang, setLang] = useLang()
  const copy = avatarCopyFor(lang)
  return (
    <PageShell title={copy.studioTitle} description={copy.studioDescription}>
      <div lang={lang} className="flex flex-col gap-6">
        <LangToggle lang={lang} onChange={setLang} />
        <AvatarStudio lang={lang} />
      </div>
    </PageShell>
  )
}
