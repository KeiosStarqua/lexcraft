import { createFileRoute } from '@tanstack/react-router'
import { languagesQueryOptions, NewGamePage } from '@/features/game-setup'

export const Route = createFileRoute('/new-game')({
  loader: ({ context }) => context.queryClient.ensureQueryData(languagesQueryOptions),
  component: NewGamePage,
})
