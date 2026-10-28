import { Link } from '@tanstack/react-router'
import { useId } from 'react'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '@/features/account/lang'
import { consentMissing, consentReady, toggleTick, type ConsentTicks } from './consent'
import { avatarCopyFor } from './copy'

interface ConsentSheetProps {
  lang: Lang
  ticks: ConsentTicks
  /** The 18+ line was affirmed before (profile or device): shown as a note, no box. */
  ageAlreadyAffirmed: boolean
  onChange: (ticks: ConsentTicks) => void
  onContinue: () => void
  onCancel: () => void
}

/**
 * The consent sheet before any photo is chosen or sent. It names the provider,
 * says the selfie is not kept, and has no pre-ticked box: Continue stays disabled
 * (and says why) until the photo consent and the 18+ line are in place.
 */
export function ConsentSheet({ lang, ticks, ageAlreadyAffirmed, onChange, onContinue, onCancel }: ConsentSheetProps) {
  const copy = avatarCopyFor(lang)
  const photoId = useId()
  const ageId = useId()
  const ready = consentReady(ticks, ageAlreadyAffirmed)
  const missing = consentMissing(ticks, ageAlreadyAffirmed)
  return (
    <Card role="group" aria-labelledby={`${photoId}-title`}>
      <CardTitle id={`${photoId}-title`}>{copy.consentTitle}</CardTitle>
      <CardDescription>{copy.consentIntro}</CardDescription>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        {copy.consentPoints.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <Button asChild variant="ghost" className="-ml-3 self-start">
        <Link to="/privacy">{copy.consentPrivacy}</Link>
      </Button>

      <div className="flex flex-col gap-1">
        <label htmlFor={photoId} className="flex min-h-11 items-start gap-3 py-2 text-sm font-medium">
          <input
            id={photoId}
            type="checkbox"
            checked={ticks.photo}
            onChange={(event) => onChange(toggleTick(ticks, 'photo', event.target.checked))}
            className="mt-0.5 size-6 shrink-0 accent-primary"
          />
          <span>{copy.consentPhotoLabel}</span>
        </label>
        {ageAlreadyAffirmed ? (
          <p className="min-h-11 py-2 text-sm text-muted-foreground">{copy.consentAgeKnown}</p>
        ) : (
          <label htmlFor={ageId} className="flex min-h-11 items-start gap-3 py-2 text-sm font-medium">
            <input
              id={ageId}
              type="checkbox"
              checked={ticks.age}
              onChange={(event) => onChange(toggleTick(ticks, 'age', event.target.checked))}
              className="mt-0.5 size-6 shrink-0 accent-primary"
            />
            <span>{copy.consentAgeLabel}</span>
          </label>
        )}
      </div>

      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {missing.includes('photo') ? copy.consentNeedPhoto : missing.includes('age') ? copy.consentNeedAge : ''}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!ready} onClick={onContinue}>
          {copy.consentContinue}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {copy.consentCancel}
        </Button>
      </div>
    </Card>
  )
}
