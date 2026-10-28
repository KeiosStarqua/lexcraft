import { RackPanel as SharedRackPanel } from '../../shared-ui/rack-panel'
import { rackTiles, type PlayAction, type PlaySession } from './session'

interface RackPanelProps {
  session: PlaySession
  dispatch: (action: PlayAction) => void
  onShuffle: () => void
  /** Online rooms: not the viewer's turn (or a move is in flight); letters and turn buttons are inert. */
  disabled?: boolean | undefined
  /** Online rooms: replaces the player-name heading and section label ("Your turn"). */
  label?: string | undefined
  /** Online rooms: replaces the "Tap letters, then tap board cells." line. */
  hint?: string | undefined
}

/** The Lexcraft rack and turn buttons: the shared panel bound to a `PlaySession`. */
export function RackPanel({ session, dispatch, onShuffle, disabled, label, hint }: RackPanelProps) {
  const { game, draft } = session
  return (
    <SharedRackPanel
      playerName={game.players[game.currentPlayerIndex]?.name}
      tiles={rackTiles(session)}
      selectedCount={draft.selected.length}
      pendingCount={draft.pending.length}
      dispatch={dispatch}
      onShuffle={onShuffle}
      disabled={disabled}
      label={label}
      hint={hint}
    />
  )
}
