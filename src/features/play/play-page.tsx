import { getRouteApi } from '@tanstack/react-router'
import { useMemo } from 'react'
import { createBoard, createDefaultCellTypeRegistry, createGameState } from '@/core'
import { Hud } from './hud'
import { toBoardView } from './phaser/board-view'
import { useBoardGame } from './use-board-game'

const route = getRouteApi('/play')

export function PlayPage() {
  const { names, languages } = route.useSearch()

  const state = useMemo(
    () =>
      createGameState({
        players: names.map((name) => ({ name })),
        languages,
        board: createBoard(),
      }),
    [names, languages],
  )
  const view = useMemo(
    () => toBoardView(state.board, createDefaultCellTypeRegistry()),
    [state.board],
  )
  const { containerRef, controls } = useBoardGame(view)

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-board-background">
      <div
        ref={containerRef}
        role="application"
        aria-label={`Game board, ${state.board.width} by ${state.board.height}. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
        tabIndex={0}
        className="absolute inset-0 touch-none outline-none [&>canvas]:block"
      />
      <Hud state={state} controls={controls} />
    </main>
  )
}
