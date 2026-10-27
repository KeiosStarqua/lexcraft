import { createFileRoute } from '@tanstack/react-router'
import { RoomPage } from '@/features/rooms'

export const Route = createFileRoute('/rooms/$code')({ component: () => <RoomPage /> })
