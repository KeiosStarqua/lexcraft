import { Check, Copy, WarningCircle } from '@phosphor-icons/react'
import { useState } from 'react'
import type { InAppBrowserName } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { copyFor, fill } from './copy'
import type { Lang } from './lang'

interface InAppHintProps {
  lang: Lang
  app: InAppBrowserName
}

/** Shown instead of the Google button inside a webview (Q13): OAuth is never started there. Guests keep playing. */
export function InAppHint({ lang, app }: InAppHintProps) {
  const copy = copyFor(lang)
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setState('copied')
    } catch {
      setState('failed')
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-left">
      <div className="flex items-start gap-2">
        <WarningCircle aria-hidden size={20} className="mt-0.5 shrink-0" />
        <div className="flex flex-col gap-1">
          <p className="font-medium">{copy.inAppTitle}</p>
          <p className="text-sm text-muted-foreground">{fill(copy.inAppBody, { app: copy.inAppApps[app] })}</p>
        </div>
      </div>
      <Button type="button" variant="secondary" onClick={copyLink} className="self-start">
        {state === 'copied' ? <Check aria-hidden size={20} /> : <Copy aria-hidden size={20} />}
        {state === 'copied' ? copy.copied : copy.copyLink}
      </Button>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {state === 'failed' ? copy.copyFailed : ''}
      </p>
    </div>
  )
}
