import { Link } from '@tanstack/react-router'
import { useAccountConfig, useSession } from '@/shared/auth'
import { Avatar } from '@/features/avatar'
import { copyFor, fill } from './copy'
import { useLang } from './lang'
import { SignInControl } from './sign-in-control'

/**
 * The one account chip of Home and Settings (plan 4.1): the nickname and avatar
 * for a signed-in player, the Google sign-in for a guest. It shows nothing to a
 * guest when sign-in is off or the service is down, and never blocks play.
 */
export function AccountChip({ className }: { className?: string }) {
  const [lang] = useLang()
  const copy = copyFor(lang)
  const session = useSession()
  const config = useAccountConfig()

  if (session.status === 'loading') {
    return <span aria-hidden className={`inline-block min-h-11 ${className ?? ''}`} />
  }

  if (session.status === 'signed-in') {
    const { nickname, avatarId } = session.profile
    return (
      <Link
        to="/account"
        aria-label={fill(copy.chipSignedIn, { name: nickname })}
        className={`inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border bg-card py-1 pr-4 pl-1.5 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${className ?? ''}`}
      >
        <Avatar avatarId={avatarId} nickname={nickname} size={32} decorative />
        <span className="truncate">{nickname}</span>
      </Link>
    )
  }

  if (session.serviceDown || config === null || !config.google) return null
  return <SignInControl lang={lang} className={className} />
}
