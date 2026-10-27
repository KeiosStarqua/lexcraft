import { useCallback, useMemo, useReducer } from 'react'
import { createDefaultCellTypeRegistry, createGame, type Board, type Dictionary } from '@/core'
import { toBoardView, useBoardGame, ZoomControls, type BoardTiles } from '@/shared/board'
import { ScoreBar, StatusLine } from './hud'
import { RackPanel } from './rack-panel'
import { createSession, currentRack, sessionReducer, shuffledOrder } from './session'
import { GameOverPanel, HandoffOverlay } from './turn-screens'

export interface PlaySetup {
  names: readonly string[]
  languages: readonly string[]
  board: Board
}

interface PlayGameProps {
  setup: PlaySetup
  dictionary: Dictionary
  notice?: string | undefined
}

/**
 * One live local game (pass-and-play). Owns the session; mount it with a `key`
 * derived from the setup so a different setup starts a fresh game.
 */
export function PlayGame({ setup, dictionary, notice }: PlayGameProps) {
  const [session, dispatch] = useReducer(sessionReducer, undefined, () =>
    createSession(
      createGame(
        {
          players: setup.names.map((name) => ({ name })),
          languages: setup.languages,
          board: setup.board,
        },
        { dictionary },
      ),
    ),
  )
  const { game, draft } = session
  const finished = game.status === 'finished'

  const view = useMemo(
    () => toBoardView(game.board, createDefaultCellTypeRegistry()),
    [game.board],
  )
  const tiles = useMemo<BoardTiles>(
    () => ({
      letters: game.letters,
      pending: draft.pending.map(({ x, y, letter }) => ({ x, y, letter })),
    }),
    [game.letters, draft.pending],
  )
  const onCellTap = useCallback((x: number, y: number) => dispatch({ type: 'tap-cell', x, y }), [])
  const { containerRef, controls } = useBoardGame(view, tiles, onCellTap)

  const placed = game.letters.filter((letter) => letter !== null).length

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-board-background">
      <ScoreBar game={game} />

      <div className="relative min-h-0 flex-1">
        <div
          ref={containerRef}
          role="application"
          aria-label={`Game board, ${game.board.width} by ${game.board.height}, ${placed} letters placed. Tap a cell to place the selected letter. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
          tabIndex={0}
          className="absolute inset-0 touch-none outline-none [&>canvas]:block"
        />
        <StatusLine error={session.error} lastMove={session.lastMove} notice={notice} />
        <ZoomControls controls={controls} />
      </div>

      {finished ? (
        <GameOverPanel game={game} />
      ) : (
        <RackPanel
          session={session}
          dispatch={dispatch}
          onShuffle={() =>
            dispatch({ type: 'shuffle', order: shuffledOrder(currentRack(game).length) })
          }
        />
      )}

      {session.handoff ? (
        <HandoffOverlay
          game={game}
          lastMove={session.lastMove}
          onContinue={() => dispatch({ type: 'continue' })}
        />
      ) : null}
    </main>
  )
}
