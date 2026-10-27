import { getRouteApi } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { createDefaultBoard, createDefaultCellTypeRegistry, createGame } from '@/core'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { Hud } from './hud'
import { toBoardView } from './phaser/board-view'
import { useBoardGame } from './use-board-game'

const route = getRouteApi('/play')

export function PlayPage() {
  const { names, languages, width, height } = route.useSearch()

  // The route loader has already loaded the word lists into the query cache.
  const { data: game } = useSuspenseQuery(gameDictionaryQueryOptions(languages))

  const state = useMemo(
    () =>
      createGame(
        {
          players: names.map((name) => ({ name })),
          languages,
          board: createDefaultBoard(width, height),
        },
        { dictionary: game.dictionary },
      ),
    [names, languages, width, height, game.dictionary],
  )
  const view = useMemo(
    () => toBoardView(state.board, createDefaultCellTypeRegistry()),
    [state.board],
  )
  const { containerRef, controls } = useBoardGame(view)
  const notice =
    game.failed.length > 0
      ? `Word list unavailable for ${game.failed.join(', ')}: any word is accepted.`
      : undefined

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-board-background">
      <div
        ref={containerRef}
        role="application"
        aria-label={`Game board, ${state.board.width} by ${state.board.height}. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
        tabIndex={0}
        className="absolute inset-0 touch-none outline-none [&>canvas]:block"
      />
      <Hud state={state} controls={controls} notice={notice} />
    </main>
  )
}
