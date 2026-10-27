import { useEffect, useMemo, useRef } from 'react'
import type { BoardTiles, BoardView } from './phaser/board-view'
import type { BoardGameHandle } from './phaser/create-board-game'

export interface BoardControls {
  zoomIn(): void
  zoomOut(): void
  fit(): void
}

/**
 * Mounts a Phaser board into the returned container ref. `view` must be
 * referentially stable (memoize it): a new view rebuilds the game. `tiles`
 * may change freely; the board redraws its letters in place.
 */
export function useBoardGame(
  view: BoardView,
  tiles: BoardTiles,
  onCellTap: (x: number, y: number) => void,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<BoardGameHandle | null>(null)
  const tilesRef = useRef(tiles)
  const tapRef = useRef(onCellTap)

  // Declared before the mount effect so the refs are current when the game is created.
  useEffect(() => {
    tilesRef.current = tiles
    handleRef.current?.setTiles(tiles)
  }, [tiles])

  useEffect(() => {
    tapRef.current = onCellTap
  }, [onCellTap])

  useEffect(() => {
    let cancelled = false
    void import('./phaser/create-board-game').then(({ createBoardGame }) => {
      const container = containerRef.current
      if (cancelled || !container) return
      const handle = createBoardGame(container, view, {
        onCellTap: (x, y) => tapRef.current(x, y),
      })
      handle.setTiles(tilesRef.current)
      handleRef.current = handle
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
