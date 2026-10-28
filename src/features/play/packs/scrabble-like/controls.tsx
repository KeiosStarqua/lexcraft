import { Sparkle } from '@phosphor-icons/react'
import { alphabetFor, type ScrabbleLikeSession } from '@/core'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { RackPanel } from '../../shared-ui/rack-panel'
import { GameOverPanel } from '../../shared-ui/turn-screens'
import {
  previewScore,
  rackTiles,
  shuffledOrder,
  currentRack,
  type WordRackAction,
  type WordRackSession,
} from './session'

interface ControlsProps {
  session: WordRackSession
  dispatch: (action: WordRackAction) => void
}

/** The staged play's points before it is committed (words plus any full-rack bonus). */
function ScoreChip({ session }: { session: WordRackSession }) {
  const preview = previewScore(session)
  if (session.draft.pending.length === 0) return null
  return (
    <p
      role="status"
      aria-live="polite"
      className="flex h-9 w-fit max-w-full items-center gap-2 overflow-hidden rounded-full border border-border bg-card px-3 text-sm whitespace-nowrap"
    >
      {preview ? (
        <>
          <span className="font-semibold tabular-nums">+{preview.total}</span>
          <span className="text-muted-foreground">{preview.words.map((word) => word.text).join(', ')}</span>
          {preview.bonuses.map((bonus) => (
            <span key={bonus.label} className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
              <Sparkle aria-hidden weight="fill" size={14} />
              {bonus.label} +{bonus.points}
            </span>
          ))}
        </>
      ) : (
        <span className="text-muted-foreground">Not a playable line yet</span>
      )}
    </p>
  )
}

/** Bottom sheet: which letter a blank tile stands for. */
function BlankPicker({ game, dispatch }: { game: ScrabbleLikeSession; dispatch: ControlsProps['dispatch'] }) {
  const letters = alphabetFor(game.setup.languages)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="blank-title"
      className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-3 rounded-t-2xl border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg"
    >
      <h2 id="blank-title" className="text-sm font-medium">
        Which letter is the blank? <span className="font-normal text-muted-foreground">It scores 0.</span>
      </h2>
      <ul aria-label="Letters" className="grid grid-cols-7 gap-1.5 sm:grid-cols-10">
        {letters.map((letter) => (
          <li key={letter} className="flex">
            <button
              type="button"
              aria-label={`Use ${letter}`}
              onClick={() => dispatch({ type: 'assign-blank', letter })}
              className="flex h-11 w-full items-center justify-center rounded-lg border-2 border-border bg-stone-50 text-lg font-bold text-stone-900 outline-none hover:bg-white focus-visible:ring-2 focus-visible:ring-ring"
            >
              {letter}
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={() => dispatch({ type: 'cancel-blank' })}>
        Cancel
      </Button>
    </div>
  )
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

/** Game over: itemized rack adjustments, then the shared winner panel. */
function EndScreen({ game }: { game: ScrabbleLikeSession }) {
  const report = game.pack.endReport
  return (
    <>
      {report ? (
        <section aria-label="Final scores" className="flex flex-col gap-2 bg-background/95 px-3 pt-3">
          <h2 className="text-sm font-medium">
            {report.reason === 'rack-out' ? 'A player used the last tile.' : 'Everyone passed in a row.'}
            <span className="ml-2 font-normal text-muted-foreground">
              {game.pack.config.endAdjustment === 'none' ? 'Tiles left on racks do not change scores.' : 'Points left on racks are settled.'}
            </span>
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {game.players.map((player) => {
              const item = report.adjustments[player.id]
              return (
                <li
                  key={player.id}
                  className={cn(
                    'flex min-h-9 items-center gap-2 rounded-lg border px-3',
                    game.winners.includes(player.id) ? 'border-ring bg-card font-semibold' : 'border-border bg-card/80',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{player.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {item ? `${item.remaining} left on rack, ${signed(item.delta)}` : ''}
                  </span>
                  <span className="w-10 text-right tabular-nums" aria-label={`${player.score} points`}>
                    {player.score}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      <GameOverPanel players={game.players} winners={game.winners} />
    </>
  )
}

/** Rack, turn buttons, score preview chip and blank picker (the bottom of a Word Rack screen). */
export function Controls({ session, dispatch }: ControlsProps) {
  const { game, draft } = session
  if (game.status === 'finished') return <EndScreen game={game} />
  return (
    <div className="flex flex-col">
      {/* Fixed-height row so the board does not resize when a chip or toast appears. */}
      <div className="flex h-12 items-end gap-2 px-3">
        {session.toast ? (
          <p
            role="status"
            className="flex h-9 w-fit items-center gap-2 rounded-full bg-amber-200 px-3 text-sm font-semibold whitespace-nowrap text-stone-900"
          >
            <Sparkle aria-hidden weight="fill" size={16} />
            {session.toast}
          </p>
        ) : null}
        <ScoreChip session={session} />
      </div>
      <RackPanel
        playerName={game.players[game.currentPlayerIndex]?.name}
        tiles={rackTiles(session)}
        selectedCount={draft.selected.length}
        pendingCount={draft.pending.length}
        dispatch={dispatch}
        onShuffle={() => dispatch({ type: 'shuffle', order: shuffledOrder(currentRack(game).length) })}
        hint="Tap tiles, then tap board cells. A ? tile is a blank."
      />
      {session.blankPrompt ? <BlankPicker game={game} dispatch={dispatch} /> : null}
    </div>
  )
}
