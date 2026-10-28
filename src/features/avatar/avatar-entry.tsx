import { UserCircle } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import type { Lang } from '@/features/account/lang'
import { avatarCopyFor } from './copy'

/** Link to `/avatar` for the account page and Settings. Shows nothing while the session loads or when the account service is down (the studio needs it). */
export function AvatarEntry({ lang, hasAvatar, className }: { lang: Lang; hasAvatar: boolean; className?: string }) {
  const session = useSession()
  if (session.status === 'loading' || (session.status === 'guest' && session.serviceDown)) return null
  const copy = avatarCopyFor(lang)
  return (
    <Button asChild variant="secondary" className={className ?? 'self-start'}>
      <Link to="/avatar">
        <UserCircle aria-hidden size={20} />
        {hasAvatar ? copy.entryChange : copy.entryCreate}
      </Link>
    </Button>
  )
}
