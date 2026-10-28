import { useCallback, useMemo, useReducer } from 'react'
import { createDefaultCellTypeRegistry, type Dictionary, type SessionSetup } from '@/core'
import { useBoardGame, ZoomControls } from '@/shared/board'
import type { AnyPackUi } from './pack-ui'
import { StatusLine } from './shared-ui/score-bar'

interface PlayGameProps {
  /** The UI of the chosen rule pack. */
  ui: AnyPackUi
  setup: SessionSetup
  dictionary: Dictionary
  notice?: string | undefined
}

/**
 * One live local game of any pack. Owns the pack's UI session; mount it with a
 * `key` derived from the setup so a different setup starts a fresh game. The
 * shell knows no rules: the pack UI supplies the HUD, controls, board data and
 * tap routing.
 */
export function PlayGame({ ui, setup, dictionary, notice }: PlayGameProps) {
  const [session, dispatch] = useReducer(ui.reducer, undefined, () =>
    ui.createSession(setup, { dictionary, cellTypes: createDefaultCellTypeRegistry(), random: Math.random }),
  )
  const status = ui.status(session)

  const view = useMemo(() => ui.boardView(session), [ui, session])
  const tiles = useMemo(() => ui.boardTiles(session), [ui, session])
  const onCellTap = useCallback(
    (x: number, y: number) => {
      const action = ui.onCellTap(session, x, y)
      if (action !== null) dispatch(action)
    },
    [ui, session],
  )
  const { containerRef, controls } = useBoardGame(view, tiles, onCellTap)

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-board-background">
      <ui.Hud session={session} />

      <div className="relative min-h-0 flex-1">
        <div
          ref={containerRef}
          role="application"
          aria-label={`Game board, ${status.board.width} by ${status.board.height}, ${status.placed} letters placed. Tap a cell to place the selected letter. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
          tabIndex={0}
          className="absolute inset-0 touch-none outline-none [&>canvas]:block"
        />
        <StatusLine error={status.error} lastMove={status.lastMove} notice={notice} />
        <ZoomControls controls={controls} />
      </div>

      <ui.Controls session={session} dispatch={dispatch} />

      {status.handoff && ui.Handoff ? <ui.Handoff session={session} dispatch={dispatch} /> : null}
    </main>
  )
}
