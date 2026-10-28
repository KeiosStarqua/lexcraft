import type { ScrabbleLikeSession } from '@/core'
import { ScoreBar as SharedScoreBar } from '../../shared-ui/score-bar'

/** Top bar of a Word Rack game: scores plus the bag size. */
export function ScoreBar({ game }: { game: ScrabbleLikeSession }) {
  return (
    <SharedScoreBar
      players={game.players}
      currentPlayerIndex={game.currentPlayerIndex}
      finished={game.status === 'finished'}
      winners={game.winners}
    >
      <p className="flex min-h-11 shrink-0 items-center rounded-lg border border-border bg-card/80 px-3 text-sm text-muted-foreground">
        Bag <span className="ml-1 tabular-nums">{game.pack.bag.length}</span>
      </p>
    </SharedScoreBar>
  )
}
