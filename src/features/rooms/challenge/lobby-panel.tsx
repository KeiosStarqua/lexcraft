import { CheckCircle, Hourglass, PencilSimple } from '@phosphor-icons/react'
import { useState } from 'react'
import type { ChallengeInput, RoomView } from '@/core'
import type { Lang } from '@/features/account/lang'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { Card, CardTitle } from '@/shared/ui/card'
import type { RoomsStorage } from '../storage'
import { AgeBox, ChallengeFields } from './challenge-fields'
import { copyFor, fill } from './copy'
import {
  agreeState,
  agreementRows,
  buildAgree,
  checkForm,
  formFromView,
  isBet,
  waitingNames,
  joinNames,
  type ChallengeForm,
  type FormProblem,
} from './logic'
import { useAgeAffirmation } from './use-age-affirmation'

interface ChallengeLobbyPanelProps {
  view: RoomView
  lang: Lang
  storage: RoomsStorage
  /** Sends the host's new proposal; `false` when the socket is down. */
  onPropose: (challenge: ChallengeInput) => boolean
  /** Sends the joiner's agreement; `false` when the socket is down. */
  onAgree: () => boolean
}

/**
 * Lobby agree panel (plan 4.2): the host's proposal, who agreed, Đồng ý for a joiner, edit
 * for the host. Renders nothing in a plain Friendly room, so the default path has no extra
 * element. The host's proposal counts as the host's agreement (no second tap).
 */
export function ChallengeLobbyPanel({ view, lang, storage, onPropose, onAgree }: ChallengeLobbyPanelProps) {
  const copy = copyFor(lang)
  const age = useAgeAffirmation(storage)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<ChallengeForm>(() => formFromView(view, lang))
  const [ageChecked, setAgeChecked] = useState(false)
  const [problem, setProblem] = useState<FormProblem | null>(null)
  const [agreeTick, setAgreeTick] = useState(false)

  if (!isBet(view) || view.challenge === undefined) return null
  const { challenge } = view
  const state = agreeState(view)
  const host = view.players.find((player) => player.seat === view.host)
  const rows = agreementRows(view, lang)
  const waiting = waitingNames(view)

  const startEdit = (): void => {
    setForm(formFromView(view, lang))
    setAgeChecked(false)
    setProblem(null)
    setEditing(true)
  }

  const save = (): void => {
    const checked = checkForm(form, {
      seats: view.config.maxPlayers,
      ageAffirmed: age.affirmed || ageChecked,
      lang,
    })
    if (!checked.ok) {
      setProblem(checked.problem)
      return
    }
    if (checked.challenge.mode === 'friendly-bet' && !age.affirmed) age.remember()
    if (onPropose(checked.challenge)) {
      setProblem(null)
      setEditing(false)
    }
  }

  const agree = (): void => {
    const message = buildAgree(age.affirmed || agreeTick)
    if (message === null) return
    if (!age.affirmed) age.remember()
    onAgree()
  }

  return (
    <Card aria-labelledby="challenge-title" lang={lang}>
      <CardTitle id="challenge-title">{copy.proposalTitle}</CardTitle>

      {editing ? (
        <>
          <ChallengeFields
            idPrefix="lobby-challenge"
            lang={lang}
            form={form}
            onChange={(next) => {
              setForm(next)
              setProblem(null)
            }}
            seats={view.config.maxPlayers}
            ageAffirmed={age.affirmed}
            ageChecked={ageChecked}
            onAgeChange={(checked) => {
              setAgeChecked(checked)
              setProblem(null)
            }}
            problem={problem}
          />
          <p className="text-sm text-muted-foreground">{copy.editWarning}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="min-w-0 flex-1" onClick={save}>
              {copy.saveButton}
            </Button>
            <Button variant="outline" className="min-w-0 flex-1" onClick={() => setEditing(false)}>
              {copy.cancelButton}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-lg font-medium">{fill(copy.proposalLine, { description: challenge.description ?? '' })}</p>
          {host ? <p className="text-sm text-muted-foreground">{fill(copy.proposedBy, { host: host.nickname })}</p> : null}
          <p className="text-sm text-muted-foreground">{copy.note}</p>

          <ul aria-label={copy.seatsLabel} className="flex flex-col gap-2">
            {rows.map((row) => (
              <li
                key={row.seat}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-lg border px-3',
                  row.agreed ? 'border-border bg-background' : 'border-dashed border-border text-muted-foreground',
                )}
              >
                {row.agreed ? (
                  <CheckCircle aria-hidden weight="fill" size={20} className="shrink-0 text-emerald-600" />
                ) : (
                  <Hourglass aria-hidden size={20} className="shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">{row.nickname}</span>
                <span className="shrink-0 text-sm">{row.label}</span>
              </li>
            ))}
          </ul>

          {state === 'must-agree' ? (
            <div className="flex flex-col gap-2">
              {!age.affirmed ? <AgeBox id="lobby-agree-age" lang={lang} checked={agreeTick} onChange={setAgreeTick} /> : null}
              <Button size="lg" disabled={!age.affirmed && !agreeTick} onClick={agree}>
                {copy.agreeButton}
              </Button>
              <p className="text-sm text-muted-foreground">{copy.agreeHelp}</p>
            </div>
          ) : null}
          {state === 'agreed' ? (
            <p role="status" className="text-sm font-medium">
              {copy.youAgreed}
            </p>
          ) : null}
          {state === 'proposer' ? (
            <div className="flex flex-col gap-2">
              {waiting.length > 0 ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {fill(copy.hostWaiting, { names: joinNames(waiting, lang) })}
                </p>
              ) : null}
              <Button variant="secondary" onClick={startEdit}>
                <PencilSimple aria-hidden size={20} />
                {copy.editButton}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  )
}
