import { Link } from '@tanstack/react-router'
import type { AvatarId } from '@/core'
import { Avatar } from '@/features/avatar/avatar'
import { Button } from '@/shared/ui/button'

/** Full-screen cover between turns so the next player's rack is not shown by accident. */
export function HandoffOverlay({
  nextName,
  lastMove,
  onContinue,
}: {
  nextName: string | undefined
  lastMove: string | null
  onContinue: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="handoff-title"
      className="fixed inset-0 z-20 flex items-center justify-center bg-background p-6"
    >
      <div className="flex w-full max-w-sm flex-col gap-4 text-center">
        <h2 id="handoff-title" className="text-2xl font-semibold tracking-tight">
          Pass the device to {nextName}
        </h2>
        {lastMove ? <p className="text-muted-foreground">{lastMove}</p> : null}
        <Button size="lg" autoFocus onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  )
}

interface GameOverPanelProps {
  players: readonly { readonly id: number; readonly name: string }[]
  winners: readonly number[]
  /** Online rooms: the only way out is back to the Rooms screen (of this venue and table). */
  exit?: { label: string; venue?: string | undefined; table?: string | undefined } | undefined
  /** Online rooms: avatar id per player index (`null` = initials). Omitted for local play: no avatar is drawn. */
  avatars?: readonly (AvatarId | null)[] | undefined
}

/** Replaces the controls when the game is over: winner(s) with their avatars, and the way out. */
export function GameOverPanel({ players, winners, exit, avatars }: GameOverPanelProps) {
  const won = players.filter((player) => winners.includes(player.id))
  const names = won.map((player) => player.name).join(' and ')
  const headline =
    won.length === 1
      ? `${names} wins!`
      : won.length === players.length && players.length > 1
        ? 'It is a tie!'
        : `${names} tie for the win!`
  return (
    <section
      aria-label="Game over"
      className="flex flex-col gap-3 bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      {avatars && won.length > 0 ? (
        <div className="flex items-center gap-3">
          <ul aria-label="Winners" className="flex shrink-0 -space-x-2">
            {won.map((player) => (
              <li key={player.id} className="rounded-full ring-2 ring-background">
                <Avatar avatarId={avatars[players.indexOf(player)] ?? null} nickname={player.name} size={40} decorative />
              </li>
            ))}
          </ul>
          <h2 className="min-w-0 text-lg font-semibold">Game over. {headline}</h2>
        </div>
      ) : (
        <h2 className="text-lg font-semibold">Game over. {headline}</h2>
      )}
      {exit ? (
        <Button asChild>
          <Link to="/rooms" search={{ venue: exit.venue, table: exit.table }}>
            {exit.label}
          </Link>
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button asChild className="flex-1">
            <Link to="/new-game">New game</Link>
          </Button>
          <Button asChild variant="secondary" className="flex-1">
            <Link to="/">Home</Link>
          </Button>
        </div>
      )}
    </section>
  )
}
