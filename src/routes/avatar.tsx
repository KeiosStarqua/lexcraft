import { createFileRoute } from '@tanstack/react-router'
import { AvatarPage } from '@/features/avatar'

export const Route = createFileRoute('/avatar')({ component: AvatarPage })
