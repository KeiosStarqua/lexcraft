import { getRouteApi } from '@tanstack/react-router'
import { useMemo } from 'react'
import {
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  createGame,
  createStubDictionary,
  DEFAULT_LANGUAGE,
  isDemoLanguage,
} from '@/core'
import { Hud } from './hud'
import { toBoardView } from './phaser/board-view'
import { useBoardGame } from './use-board-game'

const route = getRouteApi('/play')

export function PlayPage() {
  const { names, languages } = route.useSearch()

  const state = useMemo(
    () => {
      // Only en + vi have letters in the demo; the real play UI comes later.
      const playable = languages.filter(isDemoLanguage)
      return createGame(
        {
          players: names.map((name) => ({ name })),
          languages: playable.length > 0 ? playable : [DEFAULT_LANGUAGE],
          board: createDefaultBoard(),
        },
        { dictionary: createStubDictionary() },
      )
    },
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
