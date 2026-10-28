import { useState, type FormEvent } from 'react'
import { MAX_NICKNAME_LENGTH, type Profile } from '@/core'
import { saveNickname } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { copyFor, fill } from './copy'
import type { Lang } from './lang'
import { checkNickname } from './nickname'

interface NicknameFormProps {
  lang: Lang
  profile: Profile
  onSaved: (profile: Profile) => void
  /** A guest nickname worth offering once (plan 4.1), already filtered. */
  offer: string | null
  onOfferAnswered: () => void
}

/** Edit the profile nickname with the same sanitising as rooms; the server keeps the value. */
export function NicknameForm({ lang, profile, onSaved, offer, onOfferAnswered }: NicknameFormProps) {
  const copy = copyFor(lang)
  const [value, setValue] = useState(profile.nickname)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(nickname: string) {
    setSaving(true)
    const result = await saveNickname(nickname)
    setSaving(false)
    if (result.ok) {
      setValue(result.value.nickname)
      setMessage({ kind: 'ok', text: copy.nicknameSaved })
      onSaved(result.value)
    } else {
      setMessage({ kind: 'error', text: result.reason === 'invalid' ? copy.nicknameInvalid : copy.serviceDownTitle })
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const check = checkNickname(value, profile.nickname)
    if (!check.ok) {
      setMessage({ kind: 'error', text: fill(copy.nicknameProblems[check.problem], { max: MAX_NICKNAME_LENGTH }) })
      return
    }
    void save(check.value)
  }

  return (
    <Card>
      <CardTitle>{copy.nicknameLabel}</CardTitle>
      {offer !== null ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-accent p-3">
          <p className="font-medium">{fill(copy.nicknameOfferTitle, { name: offer })}</p>
          <p className="text-sm text-muted-foreground">{copy.nicknameOfferBody}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={saving}
              onClick={() => {
                onOfferAnswered()
                void save(offer)
              }}
            >
              {copy.nicknameOfferUse}
            </Button>
            <Button type="button" variant="ghost" onClick={onOfferAnswered}>
              {copy.nicknameOfferSkip}
            </Button>
          </div>
        </div>
      ) : null}
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="account-nickname">{copy.nicknameLabel}</Label>
          <Input
            id="account-nickname"
            value={value}
            maxLength={MAX_NICKNAME_LENGTH}
            autoComplete="nickname"
            autoCapitalize="words"
            aria-describedby="account-nickname-help"
            onChange={(event) => {
              setValue(event.target.value)
              setMessage(null)
            }}
          />
          <p id="account-nickname-help" className="text-sm text-muted-foreground">
            {fill(copy.nicknameHelp, { max: MAX_NICKNAME_LENGTH })}
          </p>
        </div>
        <Button type="submit" disabled={saving} className="self-start">
          {copy.nicknameSave}
        </Button>
        <p
          role={message?.kind === 'error' ? 'alert' : 'status'}
          className={`text-sm empty:hidden ${message?.kind === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {message?.text ?? ''}
        </p>
      </form>
    </Card>
  )
}
