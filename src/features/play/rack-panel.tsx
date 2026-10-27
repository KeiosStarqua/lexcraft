import { Shuffle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { rackTiles, type PlayAction, type PlaySession } from './session'

const PASS_CONFIRM_MS = 3000

interface RackPanelProps {
  session: PlaySession
  dispatch: (action: PlayAction) => void
  onShuffle: () => void
}

/** Current player's rack and the turn buttons: Play, Recall, Exchange, Pass, Shuffle. */
export function RackPanel({ session, dispatch, onShuffle }: RackPanelProps) {
  const { game, draft } = session
  const player = game.players[game.currentPlayerIndex]
  const tiles = rackTiles(session)
  const hasPending = draft.pending.length > 0
  const canExchange = draft.selected.length > 0 && !hasPending
  const [passArmed, setPassArmed] = useState(false)

  // A pass ends the turn for good (and a solo pass ends the game): ask for a second tap.
  useEffect(() => {
    if (!passArmed) return
    const timer = window.setTimeout(() => setPassArmed(false), PASS_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [passArmed])

  return (
    <section
      aria-label={`${player?.name ?? 'Player'}'s turn`}
      className="flex flex-col gap-2 bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <h2 className="text-sm font-medium">
        {player?.name}
        <span className="ml-2 font-normal text-muted-foreground">
          Tap letters, then tap board cells.
        </span>
      </h2>

      <ul aria-label="Your letters" className="flex justify-center gap-1">
        {tiles.map((tile) => (
          <li key={tile.rackIndex} className="flex max-w-12 min-w-0 flex-1">
            <button
              type="button"
              aria-pressed={tile.state === 'selected'}
              aria-label={`Letter ${tile.letter}${tile.state === 'placed' ? ', on the board' : ''}`}
              disabled={tile.state === 'placed'}
              onClick={() => dispatch({ type: 'toggle-tile', rackIndex: tile.rackIndex })}
              className={cn(
                'relative flex h-11 w-full min-w-0 items-center justify-center rounded-lg border-2 text-xl font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                tile.state === 'free' && 'border-border bg-stone-50 text-stone-900 hover:bg-white',
                tile.state === 'selected' &&
                  '-translate-y-1 border-ring bg-yellow-200 text-stone-900 shadow-md',
                tile.state === 'placed' && 'border-dashed border-border bg-transparent text-transparent',
              )}
            >
              {tile.letter}
              {tile.order !== null && draft.selected.length > 1 ? (
                <span aria-hidden className="absolute top-0.5 right-1 text-[10px] leading-none font-semibold">
                  {tile.order}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button className="min-w-0 flex-1" disabled={!hasPending} onClick={() => dispatch({ type: 'play' })}>
          Play
        </Button>
        <Button
          variant="secondary"
          className="min-w-0 flex-1"
          disabled={!hasPending && draft.selected.length === 0}
          onClick={() => dispatch({ type: 'recall' })}
        >
          Recall
        </Button>
        <Button
          variant="secondary"
          className="min-w-0 flex-1"
          disabled={!canExchange}
          title={canExchange ? undefined : 'Select rack letters (and recall any on the board) to exchange'}
          onClick={() => dispatch({ type: 'exchange' })}
        >
          Exchange
        </Button>
        <Button
          variant={passArmed ? 'default' : 'secondary'}
          className="min-w-0 flex-1"
          onClick={() => {
            if (!passArmed) {
              setPassArmed(true)
              return
            }
            setPassArmed(false)
            dispatch({ type: 'pass' })
          }}
        >
          {passArmed ? 'Tap to confirm' : 'Pass'}
        </Button>
        <Button variant="outline" size="icon" aria-label="Shuffle letters" onClick={onShuffle}>
          <Shuffle aria-hidden size={20} />
        </Button>
      </div>
    </section>
  )
}
