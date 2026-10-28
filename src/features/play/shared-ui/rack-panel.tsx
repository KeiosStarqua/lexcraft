import { Shuffle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'

const PASS_CONFIRM_MS = 3000

/** One rack slot as the panel draws it. */
export interface RackTileView {
  readonly rackIndex: number
  readonly letter: string
  readonly state: 'free' | 'selected' | 'placed'
  /** 1-based position in the selection queue when selected. */
  readonly order: number | null
  /** Per-letter points, drawn as a subscript (packs with letter values). */
  readonly value?: number | undefined
}

/** The turn actions every rack-and-board pack shares; a pack's own action type extends this. */
export type RackAction =
  | { readonly type: 'toggle-tile'; readonly rackIndex: number }
  | { readonly type: 'recall' }
  | { readonly type: 'play' }
  | { readonly type: 'exchange' }
  | { readonly type: 'pass' }

interface RackPanelProps {
  /** Heading when `label` is not given. */
  playerName: string | undefined
  tiles: readonly RackTileView[]
  /** Rack slots selected but not yet placed. */
  selectedCount: number
  /** Letters staged on the board this turn. */
  pendingCount: number
  dispatch: (action: RackAction) => void
  onShuffle: () => void
  /** Online rooms: not the viewer's turn (or a move is in flight); letters and turn buttons are inert. */
  disabled?: boolean | undefined
  /** Online rooms: replaces the player-name heading and section label ("Your turn"). */
  label?: string | undefined
  /** Online rooms: replaces the "Tap letters, then tap board cells." line. */
  hint?: string | undefined
}

/** Current player's rack and the turn buttons: Play, Recall, Exchange, Pass, Shuffle. */
export function RackPanel({
  playerName,
  tiles,
  selectedCount,
  pendingCount,
  dispatch,
  onShuffle,
  disabled = false,
  label,
  hint,
}: RackPanelProps) {
  const hasPending = pendingCount > 0
  const canExchange = selectedCount > 0 && !hasPending
  const [passArmed, setPassArmed] = useState(false)

  // A pass ends the turn for good (and a solo pass ends the game): ask for a second tap.
  useEffect(() => {
    if (!passArmed) return
    const timer = window.setTimeout(() => setPassArmed(false), PASS_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [passArmed])

  return (
    <section
      aria-label={label ?? `${playerName ?? 'Player'}'s turn`}
      className="flex flex-col gap-2 bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <h2 className="text-sm font-medium">
        {label ?? playerName}
        <span className="ml-2 font-normal text-muted-foreground">
          {hint ?? 'Tap letters, then tap board cells.'}
        </span>
      </h2>

      <ul aria-label="Your letters" className="flex justify-center gap-1">
        {tiles.map((tile) => (
          <li key={tile.rackIndex} className="flex max-w-12 min-w-0 flex-1">
            <button
              type="button"
              aria-pressed={tile.state === 'selected'}
              aria-label={`Letter ${tile.letter}${tile.state === 'placed' ? ', on the board' : ''}`}
              disabled={disabled || tile.state === 'placed'}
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
              {tile.value !== undefined ? (
                <span aria-hidden className="absolute right-1 bottom-0.5 text-[10px] leading-none font-semibold">
                  {tile.value}
                </span>
              ) : null}
              {tile.order !== null && selectedCount > 1 ? (
                <span aria-hidden className="absolute top-0.5 right-1 text-[10px] leading-none font-semibold">
                  {tile.order}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button className="min-w-0 flex-1" disabled={disabled || !hasPending} onClick={() => dispatch({ type: 'play' })}>
          Play
        </Button>
        <Button
          variant="secondary"
          className="min-w-0 flex-1"
          disabled={disabled || (!hasPending && selectedCount === 0)}
          onClick={() => dispatch({ type: 'recall' })}
        >
          Recall
        </Button>
        <Button
          variant="secondary"
          className="min-w-0 flex-1"
          disabled={disabled || !canExchange}
          title={canExchange ? undefined : 'Select rack letters (and recall any on the board) to exchange'}
          onClick={() => dispatch({ type: 'exchange' })}
        >
          Exchange
        </Button>
        <Button
          variant={passArmed ? 'default' : 'secondary'}
          className="min-w-0 flex-1"
          disabled={disabled}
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
