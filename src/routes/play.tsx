import { createFileRoute } from '@tanstack/react-router'
import {
  assertPlayable,
  PlayError,
  PlayPage,
  packUiQueryOptions,
  playSearchSchema,
  resolvePlaySetup,
} from '@/features/play'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'

export const Route = createFileRoute('/play')({
  validateSearch: playSearchSchema,
  loaderDeps: ({ search }) => ({
    mode: search.mode,
    puzzle: search.puzzle,
    names: search.names,
    languages: search.languages,
    board: search.board,
    width: search.width,
    height: search.height,
  }),
  // Checks a custom board, loads the word lists the mode needs (en/vi, cached), then checks the setup and warms the
  // mode's screens; a bad board, unsupported language or a mode that is not available throws here.
  loader: async ({ context, deps }) => {
    const resolved = resolvePlaySetup(deps)
    const { queryClient } = context
    const dictionary =
      resolved.needs.mode === 'none'
        ? null
        : await queryClient.ensureQueryData(gameDictionaryQueryOptions(resolved.needs.languages))
    assertPlayable(resolved)
    await queryClient.ensureQueryData(packUiQueryOptions(resolved.pack.id))
    return dictionary
  },
  component: PlayPage,
  errorComponent: PlayError,
})
