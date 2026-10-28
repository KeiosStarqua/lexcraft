import type { AvatarId, GameState } from '@/core'
import { ScoreBar as SharedScoreBar } from '../../shared-ui/score-bar'

interface ScoreBarProps {
  game: GameState
  /** Online rooms: connection dot per player index (`false` = offline). Omitted for local play. */
  presence?: readonly boolean[] | undefined
  /** Online rooms: where the leave button goes. Defaults to Home. */
  leave?: { to: '/' | '/rooms'; label: string } | undefined
  /** Online rooms: avatar id per player index (`null` = initials). Omitted for local play. */
  avatars?: readonly (AvatarId | null)[] | undefined
}

/** Top bar of a Lexcraft game: scores plus the bag size. */
export function ScoreBar({ game, presence, leave, avatars }: ScoreBarProps) {
  return (
    <SharedScoreBar
      players={game.players}
      currentPlayerIndex={game.currentPlayerIndex}
      finished={game.status === 'finished'}
      winners={game.winners}
      presence={presence}
      leave={leave}
      avatars={avatars}
    >
      <p className="flex min-h-11 shrink-0 items-center rounded-lg border border-border bg-card/80 px-3 text-sm text-muted-foreground">
        Bag <span className="ml-1 tabular-nums">{game.bag.length}</span>
      </p>
    </SharedScoreBar>
  )
}
