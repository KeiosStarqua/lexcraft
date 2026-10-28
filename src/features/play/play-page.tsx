import { getRouteApi } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { createStubDictionary, type LanguageCode } from '@/core'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { PlayGame } from './play-game'
import { packUiQueryOptions } from './pack-ui-registry'
import { resolvePlaySetup, type ResolvedPlay } from './play-setup'

const route = getRouteApi('/play')

export function PlayPage() {
  const search = route.useSearch()
  const { mode, puzzle, names, languages, width, height, board: boardPayload } = search
  // Throws InvalidBoardError for a bad `board` param; the route's error component shows it.
  const resolved = useMemo(
    () => resolvePlaySetup({ mode, puzzle, names, languages, width, height, board: boardPayload }),
    [mode, puzzle, names, languages, width, height, boardPayload],
  )
  // A different setup in the URL starts a fresh game.
  const key = JSON.stringify([mode, puzzle, names, languages, boardPayload ?? [width, height]])

  return resolved.needs.mode === 'none' ? (
    <PackGame key={key} resolved={resolved} />
  ) : (
    <WordListGame key={key} resolved={resolved} languages={resolved.needs.languages} />
  )
}

/** A pack that validates words: the route loader has already loaded the word lists into the query cache. */
function WordListGame({ resolved, languages }: { resolved: ResolvedPlay; languages: readonly LanguageCode[] }) {
  const { data: game } = useSuspenseQuery(gameDictionaryQueryOptions(languages))
  const notice =
    game.failed.length > 0
      ? `Word list unavailable for ${game.failed.join(', ')}: any word is accepted.`
      : undefined
  return <PackGame resolved={resolved} dictionary={game.dictionary} notice={notice} />
}

function PackGame({
  resolved,
  dictionary,
  notice,
}: {
  resolved: ResolvedPlay
  dictionary?: ReturnType<typeof createStubDictionary>
  notice?: string | undefined
}) {
  const { data: ui } = useSuspenseQuery(packUiQueryOptions(resolved.pack.id))
  // A pack with no word check never consults the dictionary.
  const fallback = useMemo(() => createStubDictionary(), [])
  return <PlayGame ui={ui} setup={resolved.setup} dictionary={dictionary ?? fallback} notice={notice} />
}
