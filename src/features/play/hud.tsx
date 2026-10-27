import { ArrowLeft, CornersOut, MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type { GameState } from '@/core'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import type { BoardControls } from './use-board-game'

/** Top bar: leave link, player scores (current player highlighted) and bag size. */
export function ScoreBar({ game }: { game: GameState }) {
  const finished = game.status === 'finished'
  return (
    <header className="flex items-start gap-2 bg-background/90 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Button asChild variant="secondary" size="icon">
        <Link to="/" aria-label="Leave game">
          <ArrowLeft aria-hidden size={20} />
        </Link>
      </Button>
      <ul aria-label="Players" className="flex min-w-0 flex-1 flex-wrap gap-2">
        {game.players.map((player, index) => {
          const current = !finished && index === game.currentPlayerIndex
          const winner = finished && game.winners.includes(player.id)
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
              <span className="max-w-28 truncate">{player.name}</span>
              <span className="tabular-nums" aria-label={`${player.score} points`}>
                {player.score}
              </span>
              {current ? <span className="sr-only">(current turn)</span> : null}
              {winner ? <span className="sr-only">(winner)</span> : null}
            </li>
          )
        })}
      </ul>
      <p className="flex min-h-11 shrink-0 items-center rounded-lg border border-border bg-card/80 px-3 text-sm text-muted-foreground">
        Bag <span className="ml-1 tabular-nums">{game.bag.length}</span>
      </p>
    </header>
  )
}

/** Zoom buttons floating over the board. */
export function ZoomControls({ controls }: { controls: BoardControls }) {
  return (
    <div role="group" aria-label="Board view" className="absolute right-3 bottom-3 flex flex-col gap-2">
      <Button variant="secondary" size="icon" aria-label="Zoom in" onClick={controls.zoomIn}>
        <MagnifyingGlassPlus aria-hidden size={22} />
      </Button>
      <Button variant="secondary" size="icon" aria-label="Zoom out" onClick={controls.zoomOut}>
        <MagnifyingGlassMinus aria-hidden size={22} />
      </Button>
      <Button variant="secondary" size="icon" aria-label="Fit board" onClick={controls.fit}>
        <CornersOut aria-hidden size={22} />
      </Button>
    </div>
  )
}

interface StatusLineProps {
  error: string | null
  lastMove: string | null
  notice?: string | undefined
}

/**
 * Feedback over the board: the last failed action (alert style), else the last
 * move. Always mounted so screen readers announce changes.
 */
export function StatusLine({ error, lastMove, notice }: StatusLineProps) {
  const text = error ?? lastMove
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-start gap-2 pr-16">
      {notice ? (
        <p className="rounded-lg border border-border bg-card/90 px-3 py-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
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
