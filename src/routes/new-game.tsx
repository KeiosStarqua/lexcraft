import { createFileRoute } from '@tanstack/react-router'
import { languagesQueryOptions, NewGamePage, newGameSearchSchema } from '@/features/game-setup'

export const Route = createFileRoute('/new-game')({
  validateSearch: newGameSearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(languagesQueryOptions),
  component: NewGamePage,
})
