import { createFileRoute } from '@tanstack/react-router'
import { BoardEditorPage } from '@/features/board-editor'

export const Route = createFileRoute('/editor')({ component: BoardEditorPage })
