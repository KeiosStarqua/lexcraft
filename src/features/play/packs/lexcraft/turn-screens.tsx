import type { AvatarId, GameState } from '@/core'
import { GameOverPanel as SharedGameOverPanel, HandoffOverlay as SharedHandoffOverlay } from '../../shared-ui/turn-screens'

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
  return (
    <SharedHandoffOverlay
      nextName={game.players[game.currentPlayerIndex]?.name}
      lastMove={lastMove}
      onContinue={onContinue}
    />
  )
}

interface GameOverPanelProps {
  game: GameState
  /** Online rooms: the only way out is back to the Rooms screen (of this venue and table). */
  exit?: { label: string; venue?: string | undefined; table?: string | undefined } | undefined
  /** Online rooms: avatar id per player index (`null` = initials). Omitted for local play. */
  avatars?: readonly (AvatarId | null)[] | undefined
}

/** Replaces the rack panel when the game is over: winner(s) and the way out. */
export function GameOverPanel({ game, exit, avatars }: GameOverPanelProps) {
  return <SharedGameOverPanel players={game.players} winners={game.winners} exit={exit} avatars={avatars} />
}
