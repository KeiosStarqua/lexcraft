import { useQueryClient } from '@tanstack/react-query'
import { SignOut } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Avatar, AvatarEntry, avatarCopyFor, useGuestAvatar } from '@/features/avatar'
import { sessionQueryKey, signOutOfAccount, useAccountConfig, useSession, useSetSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { PageShell } from '@/shared/ui/page-shell'
import { copyFor } from './copy'
import { DeleteAccount } from './delete-account'
import { DevSignIn } from './dev-sign-in'
import { MatchHistory, MatchHistoryGuest } from './history'
import { LangToggle } from './lang-toggle'
import { useLang } from './lang'
import { GUEST_NICKNAME_KEY, NICKNAME_OFFER_DONE_KEY, nicknameToOffer } from './nickname'
import { NicknameForm } from './nickname-form'
import { SignInControl } from './sign-in-control'

function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeKey(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Private mode: the offer may show again; harmless.
  }
}

type Notice = 'signed-out' | 'deleted' | null

/** `/account`: sign in (guest), or nickname, avatar, history, sign out and delete (signed in). Works as a guest page when the service is down. */
export function AccountPage() {
  const [lang, setLang] = useLang()
  const copy = copyFor(lang)
  const session = useSession()
  const config = useAccountConfig()
  const setSession = useSetSession()
  const queryClient = useQueryClient()
  const guestAvatar = useGuestAvatar()
  const [notice, setNotice] = useState<Notice>(null)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const [signInError, setSignInError] = useState(false)
  const [offerAnswered, setOfferAnswered] = useState(() => readKey(NICKNAME_OFFER_DONE_KEY) !== null)

  // Better Auth returns to the page with `?error=...` when Google sign-in fails; show it once and tidy the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.has('error')) {
      setSignInError(true)
      params.delete('error')
      params.delete('error_description')
      const rest = params.toString()
      window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''))
    }
  }, [])

  async function signOut() {
    setSignOutFailed(false)
    const result = await signOutOfAccount()
    if (result.error) {
      setSignOutFailed(true)
      return
    }
    setSession({ kind: 'guest' })
    setNotice('signed-out')
  }

  function answerOffer() {
    writeKey(NICKNAME_OFFER_DONE_KEY, '1')
    setOfferAnswered(true)
  }

  return (
    <PageShell title={copy.accountTitle} description={copy.accountDescription}>
      <div lang={lang} className="flex flex-col gap-6">
        <LangToggle lang={lang} onChange={setLang} />

        {session.status === 'loading' ? (
          <p role="status" className="text-muted-foreground">
            {copy.loadingAccount}
          </p>
        ) : null}

        {session.status === 'guest' && session.serviceDown ? (
          <Card>
            <CardTitle>{copy.serviceDownTitle}</CardTitle>
            <CardDescription>{copy.serviceDownBody}</CardDescription>
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              onClick={() => void queryClient.invalidateQueries({ queryKey: sessionQueryKey })}
            >
              {copy.retry}
            </Button>
          </Card>
        ) : null}

        {session.status === 'guest' && !session.serviceDown ? (
          <>
            {notice ? (
              <p role="status" className="rounded-lg border border-border bg-accent p-3 text-sm">
                {notice === 'deleted' ? copy.deletedNote : copy.signedOutNote}
              </p>
            ) : null}
            <Card>
              <CardTitle>{copy.guestTitle}</CardTitle>
              <CardDescription>{copy.guestBody}</CardDescription>
              {config?.google ? <SignInControl lang={lang} /> : <CardDescription>{copy.signInUnavailable}</CardDescription>}
              <p role="alert" className="text-sm text-destructive empty:hidden">
                {signInError ? copy.signInFailed : ''}
              </p>
            </Card>
            {config?.google ? <MatchHistoryGuest lang={lang} /> : null}
            <Card>
              <CardTitle>{avatarCopyFor(lang).entryTitle}</CardTitle>
              <AvatarEntry lang={lang} hasAvatar={guestAvatar !== null} />
            </Card>
            {import.meta.env.DEV ? <DevSignIn lang={lang} /> : null}
          </>
        ) : null}

        {session.status === 'signed-in' ? (
          <>
            <Card className="flex-row items-center gap-4">
              <Avatar avatarId={session.profile.avatarId} nickname={session.profile.nickname} size={56} decorative />
              <p className="min-w-0 truncate text-xl font-semibold">{session.profile.nickname}</p>
            </Card>
            <NicknameForm
              lang={lang}
              profile={session.profile}
              onSaved={(profile) => setSession({ kind: 'signed-in', profile })}
              offer={nicknameToOffer(readKey(GUEST_NICKNAME_KEY), session.profile.nickname, offerAnswered)}
              onOfferAnswered={answerOffer}
            />
            <Card>
              <CardTitle>{copy.avatarTitle}</CardTitle>
              {session.profile.avatarId === null ? <CardDescription>{copy.avatarNone}</CardDescription> : null}
              <AvatarEntry lang={lang} hasAvatar={session.profile.avatarId !== null} />
            </Card>
            <MatchHistory lang={lang} userId={session.profile.userId} />
            <Card>
              <Button type="button" variant="secondary" className="self-start" onClick={() => void signOut()}>
                <SignOut aria-hidden size={20} />
                {copy.signOut}
              </Button>
              <p role="alert" className="text-sm text-destructive empty:hidden">
                {signOutFailed ? copy.signOutFailed : ''}
              </p>
            </Card>
            <DeleteAccount
              lang={lang}
              onDeleted={() => {
                setSession({ kind: 'guest' })
                setNotice('deleted')
              }}
            />
          </>
        ) : null}

        <Button asChild variant="ghost" className="self-start">
          <Link to="/privacy">{copy.privacyLink}</Link>
        </Button>
      </div>
    </PageShell>
  )
}
