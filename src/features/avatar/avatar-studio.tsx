import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_PROFILE_NICKNAME, sanitizeNickname, type AvatarDeleteKey, type AvatarId } from '@/core'
import { sessionQueryKey, useAccountConfig, useSession, useSetSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '@/features/account/lang'
import { GUEST_NICKNAME_KEY } from '@/features/account/nickname'
import { AttachOffer } from './attach-offer'
import { affirmAge, attachAvatar, deleteAvatar, detachAvatar } from './avatar-api'
import { Avatar } from './avatar'
import { ConsentSheet } from './consent-sheet'
import { NO_CONSENT, isAgeAffirmed, readAgeAffirmed, writeAgeAffirmed, type ConsentTicks } from './consent'
import { avatarCopyFor } from './copy'
import { CropStep, type CropAdjust } from './crop-step'
import { planCrop } from './crop'
import { GenerationPanel } from './generation-panel'
import { clearGuestAvatar, useGuestAvatar, writeGuestAvatar } from './guest-record'
import { IDLE, type JobState } from './job'
import { browserRunnerDeps, resumeGeneration, startGeneration } from './job-runner'
import { encodeSelfie, loadPhoto, type LoadedPhoto, type PhotoProblem } from './reencode'
import { STOCK_QUERY_KEY, StockPicker } from './stock-picker'

type Step = 'home' | 'consent' | 'pick' | 'crop' | 'job'
type Message = 'saved' | 'saveFailed' | 'removeFailed' | null

const FLAT_ADJUST: CropAdjust = { zoom: 1, panX: 0, panY: 0 }

function guestNickname(): string {
  try {
    return sanitizeNickname(window.localStorage.getItem(GUEST_NICKNAME_KEY) ?? '') ?? DEFAULT_PROFILE_NICKNAME
  } catch {
    return DEFAULT_PROFILE_NICKNAME
  }
}

/**
 * The avatar studio (plan V2): consent sheet, camera or file pick, square crop,
 * upload with polling and cancel, preview with use / make another / throw away,
 * stock avatars, remove. A guest's avatar lives in `localStorage`; a signed-in
 * user's on the profile. The selfie stays in this component's memory only.
 */
export function AvatarStudio({ lang }: { lang: Lang }) {
  const copy = avatarCopyFor(lang)
  const session = useSession()
  const config = useAccountConfig()
  const setSession = useSetSession()
  const queryClient = useQueryClient()
  const guest = useGuestAvatar()

  const [step, setStep] = useState<Step>('home')
  const [ticks, setTicks] = useState<ConsentTicks>(NO_CONSENT)
  const [ageStored, setAgeStored] = useState(readAgeAffirmed)
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null)
  const [adjust, setAdjust] = useState<CropAdjust>(FLAT_ADJUST)
  const [pickProblem, setPickProblem] = useState<PhotoProblem | null>(null)
  const [encoding, setEncoding] = useState(false)
  const [job, setJob] = useState<JobState>(IDLE)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [nickname] = useState(guestNickname)

  const selfieRef = useRef<Blob | null>(null)
  const photoRef = useRef<LoadedPhoto | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runRef = useRef(0)
  const cameraInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    photoRef.current = photo
  }, [photo])
  useEffect(
    () => () => {
      abortRef.current?.abort()
      photoRef.current?.dispose()
    },
    [],
  )

  if (session.status === 'loading') {
    return (
      <p role="status" className="text-muted-foreground">
        {copy.loading}
      </p>
    )
  }
  if (session.status === 'guest' && session.serviceDown) {
    return (
      <Card>
        <CardTitle>{copy.serviceDownTitle}</CardTitle>
        <CardDescription>{copy.serviceDownBody}</CardDescription>
        <Button type="button" variant="secondary" className="self-start" onClick={() => void queryClient.invalidateQueries({ queryKey: sessionQueryKey })}>
          {copy.retry}
        </Button>
      </Card>
    )
  }

  const signedIn = session.status === 'signed-in'
  const profile = session.status === 'signed-in' ? session.profile : null
  const displayName = profile?.nickname ?? nickname
  const currentId: AvatarId | null = profile ? profile.avatarId : (guest?.id ?? null)
  const currentKey: AvatarDeleteKey | null = profile ? null : (guest?.deleteKey ?? null)
  const ageAlreadyAffirmed = isAgeAffirmed(profile?.ageAffirmedAt, ageStored)

  /** Stock avatars are shared and never deletable, so replacing one skips the delete call. */
  function isStock(id: AvatarId): boolean {
    return (queryClient.getQueryData<readonly AvatarId[] | null>(STOCK_QUERY_KEY) ?? []).includes(id)
  }

  function newRun(): { signal: AbortSignal; update: (state: JobState) => void } {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const id = ++runRef.current
    return { signal: controller.signal, update: (state) => void (runRef.current === id && setJob(state)) }
  }

  function stopRun() {
    abortRef.current?.abort()
    runRef.current += 1
  }

  /** Leaves the flow: drops the photo, the selfie bytes and the consent ticks. */
  function leaveFlow(next: Message = null) {
    stopRun()
    photo?.dispose()
    setPhoto(null)
    selfieRef.current = null
    setAdjust(FLAT_ADJUST)
    setPickProblem(null)
    setTicks(NO_CONSENT)
    setJob(IDLE)
    setStep('home')
    setMessage(next)
  }

  function run(image: Blob) {
    const { signal, update } = newRun()
    setJob({ phase: 'uploading' })
    setStep('job')
    void startGeneration({ image, ticks, ageAlreadyAffirmed }, browserRunnerDeps, signal, update).then((result) => {
      if (!result.started) setStep('consent')
    })
  }

  function recordAge() {
    if (ageAlreadyAffirmed || !ticks.age) return
    writeAgeAffirmed()
    setAgeStored(true)
    if (signedIn) {
      void affirmAge().then((result) => {
        if (result.ok) setSession({ kind: 'signed-in', profile: result.value })
      })
    }
  }

  async function onFile(file: File | undefined) {
    if (file === undefined) return
    setPickProblem(null)
    const loaded = await loadPhoto(file)
    if (!loaded.ok) {
      setPickProblem(loaded.problem)
      return
    }
    photo?.dispose()
    setPhoto(loaded.photo)
    setAdjust(FLAT_ADJUST)
    setStep('crop')
  }

  async function send() {
    if (photo === null) return
    const planned = planCrop(photo.width, photo.height, adjust)
    if (!planned.ok) {
      setPickProblem('too-small')
      return
    }
    setEncoding(true)
    const blob = await encodeSelfie(photo, planned.plan)
    setEncoding(false)
    if (blob === null) {
      setPickProblem('encode')
      setStep('pick')
      return
    }
    selfieRef.current = blob
    recordAge()
    run(blob)
  }

  async function checkAgain() {
    const { signal, update } = newRun()
    await resumeGeneration(job, browserRunnerDeps, signal, update)
  }

  async function adopt(id: AvatarId, key: AvatarDeleteKey | null) {
    setSaving(true)
    const previous = currentId
    const previousKey = currentKey
    if (signedIn) {
      const result = await attachAvatar(id, key)
      if (!result.ok) {
        setSaving(false)
        setMessage('saveFailed')
        return
      }
      setSession({ kind: 'signed-in', profile: result.value })
    } else {
      writeGuestAvatar({ id, deleteKey: key })
    }
    // The replaced avatar is deleted too (best effort; a stock avatar refuses and stays).
    if (previous !== null && previous !== id && !isStock(previous)) void deleteAvatar(previous, previousKey)
    setSaving(false)
    leaveFlow('saved')
  }

  function throwAway(next: Message = null) {
    if (job.phase === 'ready') void deleteAvatar(job.avatarId, job.deleteKey)
    leaveFlow(next)
  }

  function regenerate() {
    if (job.phase === 'ready') void deleteAvatar(job.avatarId, job.deleteKey)
    const selfie = selfieRef.current
    if (selfie === null) {
      setJob(IDLE)
      setStep('pick')
      return
    }
    run(selfie)
  }

  async function removeCurrent() {
    if (currentId === null) return
    setSaving(true)
    if (signedIn) {
      const result = await detachAvatar()
      if (!result.ok) {
        setSaving(false)
        setMessage('removeFailed')
        return
      }
      setSession({ kind: 'signed-in', profile: result.value })
      if (!isStock(currentId)) void deleteAvatar(currentId, null)
    } else {
      const result = isStock(currentId) ? { ok: true as const, value: true as const } : await deleteAvatar(currentId, currentKey)
      // Stock or already gone: nothing to delete on the server. Only a lost connection keeps the record.
      if (!result.ok && result.reason === 'down') {
        setSaving(false)
        setMessage('removeFailed')
        return
      }
      clearGuestAvatar()
    }
    setSaving(false)
    setConfirmRemove(false)
    setMessage(null)
  }

  const jobBack = () => {
    stopRun()
    setJob(IDLE)
    setStep(photo !== null ? 'crop' : 'pick')
  }

  return (
    <div lang={lang} className="flex flex-col gap-6">
      {step === 'home' ? (
        <>
          {guest !== null && profile ? <AttachOffer lang={lang} guest={guest} currentId={profile.avatarId !== null && isStock(profile.avatarId) ? null : profile.avatarId} onAttached={(next) => setSession({ kind: 'signed-in', profile: next })} /> : null}

          <Card>
            <CardTitle>{copy.currentLabel}</CardTitle>
            <div className="flex items-center gap-4">
              <Avatar avatarId={currentId} nickname={displayName} size={96} />
              <p className="min-w-0 truncate text-xl font-semibold">{displayName}</p>
            </div>
            {currentId === null ? <CardDescription>{copy.noAvatar}</CardDescription> : null}
            {!signedIn ? <CardDescription>{copy.guestNote}</CardDescription> : null}
            <p role="status" className={message === 'saved' ? 'text-sm text-muted-foreground' : 'text-sm text-destructive empty:hidden'}>
              {message === 'saved' ? copy.saved : message === 'saveFailed' ? copy.saveFailed : message === 'removeFailed' ? copy.removeFailed : ''}
            </p>
            {config?.avatarGeneration ? (
              <Button type="button" className="self-start" onClick={() => setStep('consent')}>
                {copy.makeFromPhoto}
              </Button>
            ) : (
              <CardDescription>{copy.generationOff}</CardDescription>
            )}
            {currentId !== null && !confirmRemove ? (
              <Button type="button" variant="ghost" className="-ml-3 self-start" disabled={saving} onClick={() => setConfirmRemove(true)}>
                {copy.removeStart}
              </Button>
            ) : null}
            {currentId !== null && confirmRemove ? (
              <div role="group" aria-label={copy.removeConfirm} className="flex flex-col gap-2 rounded-lg border border-border bg-accent p-3">
                <p className="font-medium">{copy.removeConfirm}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" disabled={saving} onClick={() => void removeCurrent()}>
                    {saving ? copy.removing : copy.removeYes}
                  </Button>
                  <Button type="button" variant="ghost" disabled={saving} onClick={() => setConfirmRemove(false)}>
                    {copy.removeKeep}
                  </Button>
                </div>
              </div>
            ) : null}
          </Card>

          <StockPicker lang={lang} current={currentId} disabled={saving} onPick={(id) => void adopt(id, null)} />
        </>
      ) : null}

      {step === 'consent' ? (
        <ConsentSheet
          lang={lang}
          ticks={ticks}
          ageAlreadyAffirmed={ageAlreadyAffirmed}
          onChange={setTicks}
          onContinue={() => setStep(photo !== null ? 'crop' : 'pick')}
          onCancel={() => leaveFlow()}
        />
      ) : null}

      {step === 'pick' ? (
        <Card>
          <CardTitle>{copy.pickTitle}</CardTitle>
          <CardDescription>{copy.pickHint}</CardDescription>
          <input ref={cameraInput} type="file" accept="image/*" capture="user" tabIndex={-1} className="hidden" onChange={(event) => { void onFile(event.target.files?.[0]); event.target.value = '' }} />
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/*" tabIndex={-1} className="hidden" onChange={(event) => { void onFile(event.target.files?.[0]); event.target.value = '' }} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => cameraInput.current?.click()}>
              {copy.takePhoto}
            </Button>
            <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
              {copy.chooseFile}
            </Button>
          </div>
          <CardDescription>{copy.cameraFallback}</CardDescription>
          <p role="alert" className="text-sm text-destructive empty:hidden">
            {pickProblem !== null ? copy.pickErrors[pickProblem] : ''}
          </p>
          <Button type="button" variant="ghost" className="self-start" onClick={() => leaveFlow()}>
            {copy.back}
          </Button>
        </Card>
      ) : null}

      {step === 'crop' && photo !== null ? (
        <>
          <CropStep lang={lang} photo={photo} adjust={adjust} busy={encoding} onAdjust={setAdjust} onSend={() => void send()} onOther={() => { setPickProblem(null); setStep('pick') }} />
          <p role="alert" className="text-sm text-destructive empty:hidden">
            {pickProblem !== null ? copy.pickErrors[pickProblem] : ''}
          </p>
        </>
      ) : null}

      {step === 'job' ? (
        <GenerationPanel
          lang={lang}
          job={job}
          nickname={displayName}
          busy={saving}
          onCancel={jobBack}
          onCheckAgain={() => void checkAgain()}
          onBack={jobBack}
          onRetryOnline={() => (selfieRef.current !== null ? run(selfieRef.current) : jobBack())}
          onUse={(id) => void adopt(id, job.phase === 'ready' ? job.deleteKey : null)}
          onRegenerate={regenerate}
          onDiscard={() => throwAway()}
          onPickStock={() => leaveFlow()}
        />
      ) : null}
    </div>
  )
}
