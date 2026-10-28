import { GoogleLogo } from '@phosphor-icons/react'
import { useState } from 'react'
import { detectCurrentInAppBrowser, signInWithGoogle } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { copyFor } from './copy'
import { InAppHint } from './in-app-hint'
import type { Lang } from './lang'

interface SignInControlProps {
  lang: Lang
  className?: string
}

/**
 * The guest-side sign-in control. Render it only when the account config says
 * `google: true`. In a webview it is the open-in-browser hint instead of the
 * Google button, so OAuth never starts there. Sign-in returns to the same page.
 */
export function SignInControl({ lang, className }: SignInControlProps) {
  const copy = copyFor(lang)
  const [inApp] = useState(detectCurrentInAppBrowser)
  const [hintOpen, setHintOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)

  async function start() {
    setStarting(true)
    setFailed(false)
    const result = await signInWithGoogle(window.location.pathname + window.location.search)
    // A successful start navigates away; only a failure comes back here.
    if (result.error) {
      setFailed(true)
      setStarting(false)
    }
  }

  if (inApp !== null) {
    return (
      <div className={className}>
        <Button type="button" variant="outline" aria-expanded={hintOpen} onClick={() => setHintOpen((open) => !open)}>
          <GoogleLogo aria-hidden size={20} />
          {copy.chipOpenInBrowser}
        </Button>
        {hintOpen ? (
          <div className="mt-3">
            <InAppHint lang={lang} app={inApp} />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className={className}>
      <Button type="button" variant="outline" disabled={starting} onClick={start}>
        <GoogleLogo aria-hidden weight="bold" size={20} />
        {copy.chipSignIn}
      </Button>
      <p role="alert" className="mt-2 text-sm text-destructive empty:hidden">
        {failed ? copy.signInFailed : ''}
      </p>
    </div>
  )
}
