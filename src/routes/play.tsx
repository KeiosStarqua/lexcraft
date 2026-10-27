import { createFileRoute } from '@tanstack/react-router'
import { PlayError, PlayPage, playSearchSchema, resolvePlayBoard } from '@/features/play'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'

export const Route = createFileRoute('/play')({
  validateSearch: playSearchSchema,
  loaderDeps: ({ search }) => ({
    languages: search.languages,
    board: search.board,
    width: search.width,
    height: search.height,
  }),
  // Checks a custom board, then loads the en/vi word lists (cached); a bad board or unsupported language throws here.
  loader: ({ context, deps }) => {
    resolvePlayBoard(deps)
    return context.queryClient.ensureQueryData(gameDictionaryQueryOptions(deps.languages))
  },
  component: PlayPage,
  errorComponent: PlayError,
})
