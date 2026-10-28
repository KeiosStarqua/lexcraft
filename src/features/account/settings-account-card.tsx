import { Link } from '@tanstack/react-router'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { AvatarEntry } from '@/features/avatar'
import { useSession } from '@/shared/auth'
import { AccountChip } from './account-chip'
import { copyFor } from './copy'
import { useLang } from './lang'

/** The Settings entry: says the account is optional, holds the chip (hidden for a guest while sign-in is off) and links to the privacy page. */
export function SettingsAccountCard() {
  const [lang] = useLang()
  const copy = copyFor(lang)
  const session = useSession()
  return (
    <Card lang={lang}>
      <CardTitle>{copy.settingsAccountTitle}</CardTitle>
      <CardDescription>{copy.settingsAccountBody}</CardDescription>
      <AccountChip className="self-start" />
      <AvatarEntry lang={lang} hasAvatar={session.status === 'signed-in' && session.profile.avatarId !== null} />
      <Button asChild variant="ghost" className="-ml-3 self-start">
        <Link to="/privacy">{copy.privacyLink}</Link>
      </Button>
    </Card>
  )
}
