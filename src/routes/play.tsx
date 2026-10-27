import { createFileRoute } from '@tanstack/react-router'
import { PlayPage, playSearchSchema } from '@/features/play'

export const Route = createFileRoute('/play')({
  validateSearch: playSearchSchema,
  component: PlayPage,
})
