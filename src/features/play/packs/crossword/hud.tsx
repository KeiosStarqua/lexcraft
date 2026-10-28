import { ArrowLeft } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { revealedCount } from '@/core'
import { Button } from '@/shared/ui/button'
import type { CrosswordUiSession } from './session'

const chip =
  'flex min-h-11 shrink-0 items-center rounded-lg border border-border bg-card/80 px-3 text-sm text-muted-foreground'

/** Top bar: leave link, puzzle title and progress, checks used, cells revealed. */
export function CrosswordHud({ session }: { session: CrosswordUiSession }) {
  const { pack, status } = session.game
  const white = pack.solution.filter((letter) => letter !== null).length
  const filled = pack.entries.filter((letter) => letter !== null).length
  const revealed = revealedCount(pack)
  return (
    <header className="flex items-start gap-2 bg-background/90 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Button asChild variant="secondary" size="icon">
        <Link to="/" aria-label="Leave game">
          <ArrowLeft aria-hidden size={20} />
        </Link>
      </Button>
      <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
        <h1 className="truncate text-sm font-semibold">{pack.puzzle.title}</h1>
        <p className="text-xs text-muted-foreground tabular-nums">
          {status === 'finished' ? 'Solved' : `${filled} of ${white} letters`}
        </p>
      </div>
      <p className={chip}>
        Checks <span className="ml-1 tabular-nums">{pack.checksUsed}</span>
      </p>
      <p className={chip}>
        Revealed <span className="ml-1 tabular-nums">{revealed}</span>
      </p>
    </header>
  )
}
