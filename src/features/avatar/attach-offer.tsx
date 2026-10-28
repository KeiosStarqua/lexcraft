import { useState } from 'react'
import type { AvatarId, Profile } from '@/core'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '@/features/account/lang'
import { attachAvatar, deleteAvatar } from './avatar-api'
import { avatarCopyFor } from './copy'
import { clearGuestAvatar, type GuestAvatar } from './guest-record'

interface AttachOfferProps {
  lang: Lang
  guest: GuestAvatar
  /** The avatar the profile has now, replaced (and deleted best-effort) when the guest one is attached; `null` for none or a stock one. */
  currentId: AvatarId | null
  onAttached: (profile: Profile) => void
}

/** After sign-in: offers to move the avatar a guest made on this device onto the account, or to delete it. */
export function AttachOffer({ lang, guest, currentId, onAttached }: AttachOfferProps) {
  const copy = avatarCopyFor(lang)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function attach() {
    setBusy(true)
    setFailed(false)
    const result = await attachAvatar(guest.id, guest.deleteKey)
    setBusy(false)
    if (!result.ok) {
      setFailed(true)
      return
    }
    if (currentId !== null && currentId !== guest.id) void deleteAvatar(currentId, null)
    clearGuestAvatar()
    onAttached(result.value)
  }

  async function discard() {
    setBusy(true)
    const result = await deleteAvatar(guest.id, guest.deleteKey)
    setBusy(false)
    // Gone already or stock: nothing left to delete, so forget the record. Only a lost connection keeps it.
    if (result.ok || result.reason !== 'down') clearGuestAvatar()
    else setFailed(true)
  }

  return (
    <Card>
      <CardTitle>{copy.attachTitle}</CardTitle>
      <CardDescription>{copy.attachBody}</CardDescription>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void attach()}>
          {busy ? copy.saving : copy.attachUse}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void discard()}>
          {copy.attachDiscard}
        </Button>
      </div>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {failed ? copy.attachFailed : ''}
      </p>
    </Card>
  )
}
