import { createFileRoute } from '@tanstack/react-router'
import { PlayError, PlayPage, playSearchSchema } from '@/features/play'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'

export const Route = createFileRoute('/play')({
  validateSearch: playSearchSchema,
  loaderDeps: ({ search }) => ({ languages: search.languages }),
  // Loads the en/vi word lists (cached); an unsupported language throws here.
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(gameDictionaryQueryOptions(deps.languages)),
  component: PlayPage,
  errorComponent: PlayError,
})
