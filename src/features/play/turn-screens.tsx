import { Link } from '@tanstack/react-router'
import type { GameState } from '@/core'
import { Button } from '@/shared/ui/button'

/** Full-screen cover between turns so the next player's rack is not shown by accident. */
export function HandoffOverlay({
  game,
  lastMove,
  onContinue,
}: {
  game: GameState
  lastMove: string | null
  onContinue: () => void
}) {
  const next = game.players[game.currentPlayerIndex]
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="handoff-title"
      className="fixed inset-0 z-20 flex items-center justify-center bg-background p-6"
    >
      <div className="flex w-full max-w-sm flex-col gap-4 text-center">
        <h2 id="handoff-title" className="text-2xl font-semibold tracking-tight">
          Pass the device to {next?.name}
        </h2>
        {lastMove ? <p className="text-muted-foreground">{lastMove}</p> : null}
        <Button size="lg" autoFocus onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  )
}

/** Replaces the rack panel when the game is over: winner(s) and the way out. */
export function GameOverPanel({ game }: { game: GameState }) {
  const winners = game.players.filter((player) => game.winners.includes(player.id))
  const names = winners.map((player) => player.name).join(' and ')
  const headline =
    winners.length === 1
      ? `${names} wins!`
      : winners.length === game.players.length && game.players.length > 1
        ? 'It is a tie!'
        : `${names} tie for the win!`
  return (
    <section
      aria-label="Game over"
      className="flex flex-col gap-3 bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <h2 className="text-lg font-semibold">Game over. {headline}</h2>
      <div className="flex gap-2">
        <Button asChild className="flex-1">
          <Link to="/new-game">New game</Link>
        </Button>
        <Button asChild variant="secondary" className="flex-1">
          <Link to="/">Home</Link>
        </Button>
      </div>
    </section>
  )
}
