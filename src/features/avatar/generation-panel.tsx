import { CircleNotch } from '@phosphor-icons/react'
import type { AvatarId } from '@/core'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '@/features/account/lang'
import { Avatar } from './avatar'
import { avatarCopyFor } from './copy'
import type { JobState } from './job'

interface GenerationPanelProps {
  lang: Lang
  job: JobState
  nickname: string
  busy: boolean
  onCancel: () => void
  onCheckAgain: () => void
  /** Back to the crop step (retry with another photo or the same one). */
  onBack: () => void
  onRetryOnline: () => void
  onUse: (avatarId: AvatarId) => void
  onRegenerate: () => void
  onDiscard: () => void
  onPickStock: () => void
}

/** What the studio shows while a generation runs and after: progress, each failure, and the preview with use / retry / discard. */
export function GenerationPanel(props: GenerationPanelProps) {
  const { lang, job, nickname, busy } = props
  const copy = avatarCopyFor(lang)

  if (job.phase === 'idle') return null

  if (job.phase === 'uploading' || job.phase === 'pending') {
    return (
      <Card>
        <p role="status" className="flex items-center gap-3">
          <CircleNotch aria-hidden size={28} className="shrink-0 motion-safe:animate-spin" />
          <span>{job.phase === 'uploading' ? copy.uploading : copy.pending}</span>
        </p>
        <Button type="button" variant="secondary" className="self-start" onClick={props.onCancel}>
          {copy.cancel}
        </Button>
      </Card>
    )
  }

  if (job.phase === 'ready') {
    return (
      <Card>
        <CardTitle>{copy.previewTitle}</CardTitle>
        <CardDescription>{copy.previewHelp}</CardDescription>
        <div className="flex justify-center">
          <Avatar avatarId={job.avatarId} nickname={nickname} size={160} />
        </div>
        <CardDescription>{copy.quotaNote}</CardDescription>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => props.onUse(job.avatarId)}>
            {busy ? copy.saving : copy.useThis}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={props.onRegenerate}>
            {copy.regenerate}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={props.onDiscard}>
            {copy.discard}
          </Button>
        </div>
      </Card>
    )
  }

  if (job.phase === 'timeout') {
    return (
      <Card>
        <CardTitle>{copy.timeoutTitle}</CardTitle>
        <p role="status">{copy.timeoutBody}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={props.onCheckAgain}>
            {copy.checkAgain}
          </Button>
          <Button type="button" variant="ghost" onClick={props.onBack}>
            {copy.back}
          </Button>
        </div>
      </Card>
    )
  }

  if (job.phase === 'offline') {
    const waiting = job.jobId !== null
    return (
      <Card>
        <p role="alert">{waiting ? copy.offlineWaiting : copy.offlineBefore}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={waiting ? props.onCheckAgain : props.onRetryOnline}>
            {waiting ? copy.checkAgain : copy.retry}
          </Button>
          <Button type="button" variant="ghost" onClick={props.onBack}>
            {copy.back}
          </Button>
        </div>
      </Card>
    )
  }

  const message = job.phase === 'quota' ? copy.quotaMessages[job.scope] : copy.failedMessages[job.reason]
  const stockHint = job.phase === 'quota' || job.reason === 'unavailable' || job.reason === 'failed' || job.reason === 'error'
  return (
    <Card>
      <p role="alert">{message}</p>
      <div className="flex flex-wrap gap-2">
        {job.phase === 'failed' && job.reason !== 'unavailable' ? (
          <Button type="button" onClick={props.onBack}>
            {copy.back}
          </Button>
        ) : null}
        {stockHint ? (
          <Button type="button" variant="secondary" onClick={props.onPickStock}>
            {copy.pickStock}
          </Button>
        ) : null}
        {job.phase === 'quota' || job.reason === 'unavailable' ? (
          <Button type="button" variant="ghost" onClick={props.onBack}>
            {copy.back}
          </Button>
        ) : null}
      </div>
    </Card>
  )
}
