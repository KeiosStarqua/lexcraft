import { ArrowLeft, CornersOut, MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type { GameState } from '@/core'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import type { BoardControls } from './use-board-game'

interface HudProps {
  state: GameState
  controls: BoardControls
  /** Shown instead of the stub text, e.g. when a word list failed to load. */
  notice?: string | undefined
}

/** Stub HUD laid over the board. Scores stay 0 until scoring rules exist. */
export function Hud({ state, controls, notice }: HudProps) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <header className="flex items-start gap-2">
        <Button asChild variant="secondary" size="icon" className="pointer-events-auto">
          <Link to="/" aria-label="Leave game">
            <ArrowLeft aria-hidden size={20} />
          </Link>
        </Button>
        <ul aria-label="Players" className="pointer-events-auto flex flex-wrap gap-2">
          {state.players.map((player, index) => (
            <li
              key={player.id}
              aria-current={index === state.currentPlayerIndex ? 'true' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm',
                index === state.currentPlayerIndex
                  ? 'border-ring bg-card font-semibold'
                  : 'border-border bg-card/80 text-muted-foreground',
              )}
            >
              <span className="max-w-28 truncate">{player.name}</span>
              <span className="tabular-nums">{player.score}</span>
            </li>
          ))}
        </ul>
      </header>

      <footer className="flex items-end justify-between gap-2">
        <p className="pointer-events-auto rounded-lg border border-border bg-card/90 px-3 py-2 text-sm text-muted-foreground">
          {notice ?? 'Letters and moves: not designed yet'}
        </p>
        <div role="group" aria-label="Board view" className="pointer-events-auto flex flex-col gap-2">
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
      </footer>
    </div>
  )
}
