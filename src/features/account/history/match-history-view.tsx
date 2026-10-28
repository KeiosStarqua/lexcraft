import { ClockCounterClockwise, Equals, Prohibit, Trophy, X } from '@phosphor-icons/react'
import type { ComponentType } from 'react'
import type { MatchResult } from '@/core'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '../lang'
import { historyCopyFor } from './history-copy'
import { describeMatch, type HistoryState, type MatchRow } from './history-model'

interface MatchHistoryViewProps {
  lang: Lang
  state: HistoryState
  onRetry: () => void
  onLoadMore: () => void
  /** Fixed zone for tests; the device zone otherwise. */
  timeZone?: string
}

const CHIPS: Record<MatchResult, { Icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>; className: string }> = {
  win: { Icon: Trophy, className: 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' },
  loss: { Icon: X, className: 'border-border bg-muted text-foreground' },
  tie: { Icon: Equals, className: 'border-sky-600 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200' },
  none: { Icon: Prohibit, className: 'border-border bg-background text-muted-foreground' },
}

/** The result is always words plus an icon, never colour alone. */
function ResultChip({ row }: { row: MatchRow }) {
  const { Icon, className } = CHIPS[row.result]
  return (
    <span
      data-result={row.result}
      className={cn('inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium', className)}
    >
      <Icon aria-hidden size={16} />
      {row.resultLabel}
    </span>
  )
}

function MatchItem({ row }: { row: MatchRow }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 font-medium break-words">{row.title}</p>
        <ResultChip row={row} />
      </div>
      <p className="text-sm text-muted-foreground">
        <time dateTime={row.dateTime}>{row.dateLabel}</time> · {row.where}
      </p>
      <p className="text-sm">{row.scores}</p>
      {row.note ? <p className="text-sm text-muted-foreground">{row.note}</p> : null}
      {row.agreement ? <p className="rounded-md bg-accent p-2 text-sm break-words">{row.agreement}</p> : null}
    </li>
  )
}

/** The `/account` history card for a signed-in user: every state is a plain sentence, none blocks the rest of the page. */
export function MatchHistoryView({ lang, state, onRetry, onLoadMore, timeZone }: MatchHistoryViewProps) {
  const copy = historyCopyFor(lang)
  return (
    <Card aria-labelledby="match-history-title" role="region">
      <div className="flex flex-col gap-1">
        <CardTitle id="match-history-title" className="flex items-center gap-2">
          <ClockCounterClockwise aria-hidden size={22} />
          {copy.title}
        </CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </div>

      {state.kind === 'loading' ? (
        <p role="status" className="text-muted-foreground">
          {copy.loading}
        </p>
      ) : null}

      {state.kind === 'offline' ? (
        <p role="status" className="rounded-lg border border-border bg-accent p-3 text-sm">
          {copy.offline}
        </p>
      ) : null}

      {state.kind === 'error' ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-sm text-destructive">
            {copy.error}
          </p>
          <Button type="button" variant="secondary" className="self-start" onClick={onRetry}>
            {copy.retry}
          </Button>
        </div>
      ) : null}

      {state.kind === 'empty' ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium">{copy.emptyTitle}</p>
          <CardDescription>{copy.emptyBody}</CardDescription>
        </div>
      ) : null}

      {state.kind === 'list' ? (
        <>
          <ol aria-label={copy.listLabel} className="flex flex-col gap-3">
            {state.entries.map((entry) => (
              <MatchItem key={entry.id} row={describeMatch(entry, lang, copy, timeZone)} />
            ))}
          </ol>
          {state.moreError ? (
            <p role="alert" className="text-sm text-destructive">
              {state.moreError === 'offline' ? copy.loadMoreOffline : copy.loadMoreError}
            </p>
          ) : null}
          {state.hasMore ? (
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              disabled={state.loadingMore}
              aria-busy={state.loadingMore}
              onClick={onLoadMore}
            >
              {state.loadingMore ? copy.loadingMore : state.moreError ? copy.retry : copy.loadMore}
            </Button>
          ) : null}
        </>
      ) : null}
    </Card>
  )
}

/** Guest state: a sentence only (the sign-in control sits on the card above on `/account`). */
export function MatchHistoryGuest({ lang }: { lang: Lang }) {
  const copy = historyCopyFor(lang)
  return (
    <Card>
      <CardTitle className="flex items-center gap-2">
        <ClockCounterClockwise aria-hidden size={22} />
        {copy.guestTitle}
      </CardTitle>
      <CardDescription>{copy.guestBody}</CardDescription>
    </Card>
  )
}
