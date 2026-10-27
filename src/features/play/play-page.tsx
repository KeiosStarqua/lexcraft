import { getRouteApi } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { PlayGame } from './play-game'

const route = getRouteApi('/play')

export function PlayPage() {
  const { names, languages, width, height } = route.useSearch()

  // The route loader has already loaded the word lists into the query cache.
  const { data: game } = useSuspenseQuery(gameDictionaryQueryOptions(languages))
  const notice =
    game.failed.length > 0
      ? `Word list unavailable for ${game.failed.join(', ')}: any word is accepted.`
      : undefined

  return (
    <PlayGame
      // A different setup in the URL starts a fresh game.
      key={JSON.stringify([names, languages, width, height])}
      setup={{ names, languages, width, height }}
      dictionary={game.dictionary}
      notice={notice}
    />
  )
}
