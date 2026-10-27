import { createFileRoute } from '@tanstack/react-router'
import { RoomsLayout, roomsSearchSchema } from '@/features/rooms'

export const Route = createFileRoute('/rooms')({
  validateSearch: roomsSearchSchema,
  component: RoomsLayout,
})
