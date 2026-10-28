import { ArrowLeft } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { AvatarId } from '@/core'
import { Avatar } from '@/features/avatar/avatar'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'

export interface ScorePlayer {
  readonly id: number
  readonly name: string
  readonly score: number
}

interface ScoreBarProps {
  players: readonly ScorePlayer[]
  currentPlayerIndex: number
  finished: boolean
  winners: readonly number[]
  /** Online rooms: connection dot per player index (`false` = offline). Omitted for local play. */
  presence?: readonly boolean[] | undefined
  /** Online rooms: where the leave button goes. Defaults to Home. */
  leave?: { to: '/' | '/rooms'; label: string } | undefined
  /** Online rooms: avatar id per player index (`null` = initials). Omitted for local play: no avatar is drawn. */
  avatars?: readonly (AvatarId | null)[] | undefined
  /** Pack-specific chips after the scores, e.g. the bag size. */
  children?: ReactNode
}

/** Top bar: leave link, player scores (current player highlighted) and pack chips. */
export function ScoreBar({ players, currentPlayerIndex, finished, winners, presence, leave, avatars, children }: ScoreBarProps) {
  return (
    <header className="flex items-start gap-2 bg-background/90 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Button asChild variant="secondary" size="icon">
        <Link to={leave?.to ?? '/'} aria-label={leave?.label ?? 'Leave game'}>
          <ArrowLeft aria-hidden size={20} />
        </Link>
      </Button>
      <ul aria-label="Players" className="flex min-w-0 flex-1 flex-wrap gap-2">
        {players.map((player, index) => {
          const current = !finished && index === currentPlayerIndex
          const winner = finished && winners.includes(player.id)
          return (
            <li
              key={player.id}
              aria-current={current ? 'true' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm',
                current || winner
                  ? 'border-ring bg-card font-semibold ring-1 ring-ring'
                  : 'border-border bg-card/80 text-muted-foreground',
              )}
            >
              {presence ? (
                <span
                  aria-hidden
                  className={cn('size-2 shrink-0 rounded-full', presence[index] === false ? 'bg-muted-foreground/50' : 'bg-emerald-500')}
                />
              ) : null}
              {avatars ? <Avatar avatarId={avatars[index] ?? null} nickname={player.name} size={28} decorative /> : null}
              <span className="max-w-28 truncate">{player.name}</span>
              <span className="tabular-nums" aria-label={`${player.score} points`}>
                {player.score}
              </span>
              {presence?.[index] === false ? <span className="sr-only">(offline)</span> : null}
              {current ? <span className="sr-only">(current turn)</span> : null}
              {winner ? <span className="sr-only">(winner)</span> : null}
            </li>
          )
        })}
      </ul>
      {children}
    </header>
  )
}

interface StatusLineProps {
  error: string | null
  lastMove: string | null
  /** One banner, or several (online rooms: reconnecting, whose turn it is ...). */
  notice?: string | readonly string[] | undefined
}

/**
 * Feedback over the board: the last failed action (alert style), else the last
 * move. Always mounted so screen readers announce changes.
 */
export function StatusLine({ error, lastMove, notice }: StatusLineProps) {
  const text = error ?? lastMove
  const notices = typeof notice === 'string' ? [notice] : (notice ?? [])
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-start gap-2 pr-16">
      {notices
        .filter((line) => line !== '')
        .map((line) => (
          <p
            key={line}
            className="rounded-lg border border-border bg-card/90 px-3 py-2 text-sm text-muted-foreground"
          >
            {line}
          </p>
        ))}
      <p
        role="status"
        aria-live="polite"
        className={cn(
          'rounded-lg border px-3 py-2 text-sm shadow-sm',
          text === null && 'hidden',
          error !== null
            ? 'border-destructive bg-card text-destructive'
            : 'border-border bg-card/90 text-card-foreground',
        )}
      >
        {text}
      </p>
    </div>
  )
}
