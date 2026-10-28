import { Check } from '@phosphor-icons/react'
import { MAX_REWARD_DESCRIPTION_LENGTH } from '@/core'
import type { Lang } from '@/features/account/lang'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { copyFor, fill } from './copy'
import { canOfferBet, problemText, type ChallengeForm, type FormProblem } from './logic'
import { presetsFor } from './presets'

interface ChallengeFieldsProps {
  /** Unique per page, for the ids of the labels. */
  idPrefix: string
  lang: Lang
  form: ChallengeForm
  onChange: (form: ChallengeForm) => void
  /** Seats of the room being created or edited: a Friendly Bet needs exactly 2. */
  seats: number
  /** Already affirmed on this device or profile: the 18+ box is not shown. */
  ageAffirmed: boolean
  ageChecked: boolean
  onAgeChange: (checked: boolean) => void
  problem: FormProblem | null
}

const choiceClass = 'h-auto w-full flex-col items-start gap-0.5 py-2 text-left whitespace-normal'

/**
 * The create-room / host-edit choice (plan 4.2): "Chơi vui" is selected and needs nothing more;
 * "Chơi vui có thỏa thuận" opens the presets, the free text and (once per device) the 18+ box.
 */
export function ChallengeFields({
  idPrefix,
  lang,
  form,
  onChange,
  seats,
  ageAffirmed,
  ageChecked,
  onAgeChange,
  problem,
}: ChallengeFieldsProps) {
  const copy = copyFor(lang)
  const betAllowed = canOfferBet(seats)
  const bet = form.mode === 'friendly-bet'
  const modeLabelId = `${idPrefix}-mode-label`
  const presetLabelId = `${idPrefix}-preset-label`
  const reasonId = `${idPrefix}-bet-reason`
  const noteId = `${idPrefix}-note`
  const customId = `${idPrefix}-custom`
  const ageId = `${idPrefix}-age`
  const problemId = `${idPrefix}-problem`
  const presets = presetsFor(lang)
  const customLength = Array.from(form.custom).length

  return (
    <div className="flex flex-col gap-3" lang={lang}>
      <p id={modeLabelId} className="text-sm font-medium">
        {copy.modeLabel}
      </p>
      <div role="radiogroup" aria-labelledby={modeLabelId} className="flex flex-col gap-2">
        <Button
          type="button"
          role="radio"
          aria-checked={!bet}
          variant={!bet ? 'default' : 'outline'}
          className={choiceClass}
          onClick={() => onChange({ ...form, mode: 'friendly' })}
        >
          <span className="flex items-center gap-2 font-semibold">
            {!bet ? <Check aria-hidden weight="bold" size={16} /> : null}
            {copy.friendlyTitle}
          </span>
          <span className="text-xs font-normal opacity-80">{copy.friendlyHint}</span>
        </Button>
        <Button
          type="button"
          role="radio"
          aria-checked={bet}
          aria-disabled={!betAllowed || undefined}
          aria-describedby={betAllowed ? noteId : `${reasonId} ${noteId}`}
          variant={bet ? 'default' : 'outline'}
          className={cn(choiceClass, !betAllowed && 'cursor-not-allowed opacity-60')}
          onClick={() => {
            if (betAllowed) onChange({ ...form, mode: 'friendly-bet' })
          }}
        >
          <span className="flex items-center gap-2 font-semibold">
            {bet ? <Check aria-hidden weight="bold" size={16} /> : null}
            {copy.betTitle}
          </span>
          <span className="text-xs font-normal opacity-80">{copy.betHint}</span>
        </Button>
      </div>
      {!betAllowed ? (
        <p id={reasonId} className="text-sm text-muted-foreground">
          {copy.betNeedsTwo}
        </p>
      ) : null}
      <p id={noteId} className="text-sm text-muted-foreground">
        {copy.note}
      </p>

      {bet ? (
        <>
          <p id={presetLabelId} className="text-sm font-medium">
            {copy.presetsLabel}
          </p>
          <div role="radiogroup" aria-labelledby={presetLabelId} className="flex flex-col gap-2">
            {presets.map((option) => {
              const selected = form.preset === option.id
              return (
                <Button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  variant={selected ? 'default' : 'outline'}
                  className="w-full justify-start text-left whitespace-normal"
                  onClick={() => onChange({ ...form, preset: option.id })}
                >
                  {selected ? <Check aria-hidden weight="bold" size={16} /> : null}
                  {option.label}
                </Button>
              )
            })}
          </div>

          {form.preset === 'custom' ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={customId}>{copy.customLabel}</Label>
              <Input
                id={customId}
                value={form.custom}
                maxLength={MAX_REWARD_DESCRIPTION_LENGTH}
                autoComplete="off"
                placeholder={copy.customPlaceholder}
                aria-invalid={problem === 'description-empty' || problem === 'description-invalid' ? true : undefined}
                aria-describedby={`${customId}-count`}
                onChange={(event) => onChange({ ...form, custom: event.target.value })}
              />
              <p id={`${customId}-count`} className="text-xs text-muted-foreground">
                {fill(copy.customCounter, { count: customLength, max: MAX_REWARD_DESCRIPTION_LENGTH })}
              </p>
            </div>
          ) : null}

          {!ageAffirmed ? (
            <AgeBox id={ageId} lang={lang} checked={ageChecked} onChange={onAgeChange} invalid={problem === 'age-required'} />
          ) : null}
        </>
      ) : null}

      {problem ? (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problemText(problem, lang)}
        </p>
      ) : null}
    </div>
  )
}

/** "Tôi từ 18 tuổi trở lên": a soft affirmation, never pre-ticked. */
export function AgeBox({
  id,
  lang,
  checked,
  onChange,
  invalid = false,
}: {
  id: string
  lang: Lang
  checked: boolean
  onChange: (checked: boolean) => void
  invalid?: boolean
}) {
  const copy = copyFor(lang)
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={`${id}-help`}
          className="size-6 shrink-0 accent-primary"
          onChange={(event) => onChange(event.target.checked)}
        />
        {copy.ageLabel}
      </label>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {copy.ageHelp}
      </p>
    </div>
  )
}
