import { useEffect, useMemo, useRef } from 'react'
import type { BoardView } from './phaser/board-view'
import type { BoardGameHandle } from './phaser/create-board-game'

export interface BoardControls {
  zoomIn(): void
  zoomOut(): void
  fit(): void
}

/**
 * Mounts a Phaser board into the returned container ref. `view` must be
 * referentially stable (memoize it): a new view rebuilds the game.
 */
export function useBoardGame(view: BoardView) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<BoardGameHandle | null>(null)

  useEffect(() => {
    let cancelled = false
    void import('./phaser/create-board-game').then(({ createBoardGame }) => {
      const container = containerRef.current
      if (cancelled || !container) return
      handleRef.current = createBoardGame(container, view)
    })
    return () => {
      cancelled = true
      handleRef.current?.destroy()
      handleRef.current = null
    }
  }, [view])

  const controls = useMemo<BoardControls>(
    () => ({
      zoomIn: () => handleRef.current?.zoomIn(),
      zoomOut: () => handleRef.current?.zoomOut(),
      fit: () => handleRef.current?.fit(),
    }),
    [],
  )

  return { containerRef, controls }
}
