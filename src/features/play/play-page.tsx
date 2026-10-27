import { getRouteApi } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { PlayGame } from './play-game'
import { resolvePlayBoard } from './play-board'

const route = getRouteApi('/play')

export function PlayPage() {
  const { names, languages, width, height, board: boardPayload } = route.useSearch()
  // Throws InvalidBoardError for a bad `board` param; the route's error component shows it.
  const board = useMemo(
    () => resolvePlayBoard({ board: boardPayload, width, height }),
    [boardPayload, width, height],
  )

  // The route loader has already loaded the word lists into the query cache.
  const { data: game } = useSuspenseQuery(gameDictionaryQueryOptions(languages))
  const notice =
    game.failed.length > 0
      ? `Word list unavailable for ${game.failed.join(', ')}: any word is accepted.`
      : undefined

  return (
    <PlayGame
      // A different setup in the URL starts a fresh game.
      key={JSON.stringify([names, languages, boardPayload ?? [width, height]])}
      setup={{ names, languages, board }}
      dictionary={game.dictionary}
      notice={notice}
    />
  )
}
