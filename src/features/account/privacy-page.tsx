import { useLang } from './lang'
import { LangToggle } from './lang-toggle'
import { privacyCopyFor } from './privacy-copy'
import { PageShell } from '@/shared/ui/page-shell'

/** `/privacy`: static, offline-safe, vi and en. No network calls. */
export function PrivacyPage() {
  const [lang, setLang] = useLang()
  const copy = privacyCopyFor(lang)
  return (
    <PageShell title={copy.title} description={copy.intro}>
      <div lang={lang} className="flex flex-col gap-6">
        <LangToggle lang={lang} onChange={setLang} />
        {copy.sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="text-muted-foreground">
                {paragraph}
              </p>
            ))}
            {section.bullets ? (
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        <p className="text-sm text-muted-foreground">{copy.updated}</p>
      </div>
    </PageShell>
  )
}
