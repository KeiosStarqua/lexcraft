import { Backspace, CaretLeft, CaretRight, CheckCircle, Eye, ListNumbers } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { crosswordAlphabet, clueOf, revealedCount, type CrosswordSlot } from '@/core'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { Sheet } from './sheet'
import { cursorSlot, type CrosswordAction, type CrosswordUiSession } from './session'

interface ControlsProps {
  session: CrosswordUiSession
  dispatch: (action: CrosswordAction) => void
}

const dirLabel = (slot: Pick<CrosswordSlot, 'dir'>) => (slot.dir === 'across' ? 'Across' : 'Down')

type SheetKind = 'clues' | 'check' | 'reveal' | null

/** Crossword controls: clue bar, letter keyboard, Clues / Check / Reveal; the solved panel at the end. */
export function CrosswordControls({ session, dispatch }: ControlsProps) {
  if (session.game.status === 'finished') return <SolvedPanel session={session} dispatch={dispatch} />
  return <PlayControls session={session} dispatch={dispatch} />
}

function PlayControls({ session, dispatch }: ControlsProps) {
  const { pack } = session.game
  const [sheet, setSheet] = useState<SheetKind>(null)
  useCrosswordKeys(dispatch, sheet === null)
  const slot = cursorSlot(pack, session.cursor)
  const alphabet = crosswordAlphabet(pack.puzzle.language) ?? []

  return (
    <section
      aria-label="Crossword controls"
      className="flex flex-col items-center bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex w-full max-w-xl flex-col gap-2">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="icon" aria-label="Previous clue" onClick={() => dispatch({ type: 'step-clue', delta: -1 })}>
            <CaretLeft aria-hidden size={20} />
          </Button>
          <button
            type="button"
            aria-label="Switch between across and down"
            onClick={() => dispatch({ type: 'toggle-dir' })}
            className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {slot ? (
              <>
                <span className="text-xs font-semibold text-muted-foreground">
                  {slot.number} {dirLabel(slot)} · {slot.length} letters
                </span>
                <span className="line-clamp-2 text-sm leading-snug">{clueOf(pack.puzzle, slot)}</span>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">Tap a white cell to start.</span>
            )}
          </button>
          <Button variant="secondary" size="icon" aria-label="Next clue" onClick={() => dispatch({ type: 'step-clue', delta: 1 })}>
            <CaretRight aria-hidden size={20} />
          </Button>
        </div>

        <div role="group" aria-label="Letters" className="grid grid-cols-7 gap-1">
          {alphabet.map((letter) => (
            <Button
              key={letter}
              variant="secondary"
              className="px-0 text-base font-semibold"
              onClick={() => dispatch({ type: 'letter', letter })}
            >
              {letter}
            </Button>
          ))}
          <Button
            variant="secondary"
            className="col-span-2 px-0"
            aria-label="Delete letter"
            onClick={() => dispatch({ type: 'backspace' })}
          >
            <Backspace aria-hidden size={22} />
          </Button>
        </div>

        <div className="flex gap-2">
          <Button variant="secondary" className="min-w-0 flex-1" onClick={() => setSheet('clues')}>
            <ListNumbers aria-hidden size={20} />
            Clues
          </Button>
          <Button variant="secondary" className="min-w-0 flex-1" onClick={() => setSheet('check')}>
            <CheckCircle aria-hidden size={20} />
            Check
          </Button>
          <Button variant="secondary" className="min-w-0 flex-1" onClick={() => setSheet('reveal')}>
            <Eye aria-hidden size={20} />
            Reveal
          </Button>
        </div>

        {sheet === 'clues' ? (
          <Sheet title="Clues" onClose={() => setSheet(null)}>
            <ClueList
              session={session}
              onPick={(target) => {
                dispatch({ type: 'select-clue', dir: target.dir, number: target.number })
                setSheet(null)
              }}
            />
          </Sheet>
        ) : null}
        {sheet === 'check' ? (
          <Sheet title="Check" onClose={() => setSheet(null)}>
            <ActionList
              note="Marks the letters you have entered. Empty cells are left alone."
              actions={[
                { label: 'Check letter', run: () => dispatch({ type: 'check', scope: 'cell' }) },
                { label: 'Check word', run: () => dispatch({ type: 'check', scope: 'entry' }) },
                { label: 'Check puzzle', run: () => dispatch({ type: 'check', scope: 'grid' }) },
              ]}
              onDone={() => setSheet(null)}
            />
          </Sheet>
        ) : null}
        {sheet === 'reveal' ? (
          <Sheet title="Reveal" onClose={() => setSheet(null)}>
            <ActionList
              note="Fills in the answer and locks it. Revealed letters are counted in your result."
              actions={[
                { label: 'Reveal letter', run: () => dispatch({ type: 'reveal', scope: 'cell' }) },
                { label: 'Reveal word', run: () => dispatch({ type: 'reveal', scope: 'entry' }) },
              ]}
              onDone={() => setSheet(null)}
            />
          </Sheet>
        ) : null}
      </div>
    </section>
  )
}

function ActionList({
  note,
  actions,
  onDone,
}: {
  note: string
  actions: readonly { label: string; run: () => void }[]
  onDone: () => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{note}</p>
      {actions.map((action) => (
        <Button
          key={action.label}
          variant="secondary"
          className="justify-start"
          onClick={() => {
            action.run()
            onDone()
          }}
        >
          {action.label}
        </Button>
      ))}
    </div>
  )
}

/** Across and Down lists; picking a clue moves the cursor there. */
function ClueList({ session, onPick }: { session: CrosswordUiSession; onPick: (slot: CrosswordSlot) => void }) {
  const { pack } = session.game
  const current = cursorSlot(pack, session.cursor)
  return (
    <div className="flex flex-col gap-4">
      {(['across', 'down'] as const).map((dir) => (
        <section key={dir} aria-label={dir === 'across' ? 'Across clues' : 'Down clues'}>
          <h3 className="mb-1 text-sm font-semibold">{dir === 'across' ? 'Across' : 'Down'}</h3>
          <ul className="flex flex-col gap-1">
            {pack.grid.slots
              .filter((slot) => slot.dir === dir)
              .map((slot) => {
                const done = slot.cells.every((cell) => pack.entries[cell] !== null)
                const active = current?.dir === slot.dir && current.number === slot.number
                return (
                  <li key={slot.number}>
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => onPick(slot)}
                      className={cn(
                        'flex min-h-11 w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-ring bg-card font-medium ring-1 ring-ring' : 'border-border bg-card/60',
                      )}
                    >
                      <span className="w-6 shrink-0 font-semibold tabular-nums">{slot.number}</span>
                      <span className="flex-1">{clueOf(pack.puzzle, slot)}</span>
                      {done ? <span className="shrink-0 text-xs text-muted-foreground">filled</span> : null}
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function SolvedPanel({ session, dispatch }: ControlsProps) {
  const { pack } = session.game
  const revealed = revealedCount(pack)
  return (
    <section
      aria-label="Puzzle solved"
      className="flex flex-col items-center bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex w-full max-w-xl flex-col gap-3">
      <h2 className="text-lg font-semibold">Solved! {pack.puzzle.title}</h2>
      <p className="text-sm text-muted-foreground">
        Checks used: <span className="tabular-nums">{pack.checksUsed}</span>. Letters revealed:{' '}
        <span className="tabular-nums">{revealed}</span>
        {pack.checksUsed === 0 && revealed === 0 ? '. A clean solve.' : '.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button className="min-w-0 flex-1" autoFocus onClick={() => dispatch({ type: 'restart' })}>
          Play again
        </Button>
        <Button asChild variant="secondary" className="min-w-0 flex-1">
          <Link to="/new-game">New game</Link>
        </Button>
        <Button asChild variant="secondary" className="min-w-0 flex-1">
          <Link to="/">Home</Link>
        </Button>
      </div>
      </div>
    </section>
  )
}

const ARROWS: Readonly<Record<string, { dx: -1 | 0 | 1; dy: -1 | 0 | 1 }>> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
}

/** Keys that mean something to a focused control (activate, edit text, move focus). */
const isFormTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)

/** Board focus: where Tab and Space belong to the puzzle rather than to a focused control. */
const isBoardTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest('[role="application"]') !== null

/**
 * Physical keyboard: letters, Backspace / Delete, arrows, Tab / Shift+Tab (next
 * or previous clue) and Space (across/down). Registered in the capture phase so
 * a handled key does not also pan the Phaser camera (it pans on arrows and
 * a/d/s/w); keys the puzzle does not use still reach it (+ - 0 zoom). Tab and
 * Space only act while the board has focus, so buttons stay reachable by
 * keyboard; Escape lets go of the board so Tab moves on.
 */
function useCrosswordKeys(dispatch: (action: CrosswordAction) => void, enabled: boolean) {
  const dispatchRef = useRef(dispatch)
  useEffect(() => {
    dispatchRef.current = dispatch
  }, [dispatch])

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isFormTarget(event.target)) return
      const arrow = ARROWS[event.key]
      let action: CrosswordAction | null = null
      if (arrow) action = { type: 'move', ...arrow }
      else if (event.key === 'Backspace' || event.key === 'Delete') action = { type: 'backspace' }
      else if (event.key === 'Tab' && isBoardTarget(event.target)) {
        action = { type: 'step-clue', delta: event.shiftKey ? -1 : 1 }
      } else if (event.key === ' ' && isBoardTarget(event.target)) action = { type: 'toggle-dir' }
      else if (event.key === 'Escape') {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      } else if (event.key.length === 1 && /^\p{L}$/u.test(event.key)) {
        action = { type: 'letter', letter: event.key }
      }
      if (action === null) return
      event.preventDefault()
      event.stopPropagation()
      dispatchRef.current(action)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [enabled])
}

