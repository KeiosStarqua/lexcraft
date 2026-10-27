import { useEffect, useMemo, useRef } from 'react'
import type { BoardTiles, BoardView } from './phaser/board-view'
import type { BoardGameHandle } from './phaser/create-board-game'

export interface BoardControls {
  zoomIn(): void
  zoomOut(): void
  fit(): void
}

/**
 * Mounts a Phaser board into the returned container ref. Changing the board
 * size rebuilds the game (and refits the camera); changing only the cells of
 * the same size, or `tiles`, redraws in place and keeps the camera. Memoize
 * `view` so it only changes when the board does.
 */
export function useBoardGame(
  view: BoardView,
  tiles: BoardTiles,
  onCellTap: (x: number, y: number) => void,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<BoardGameHandle | null>(null)
  const viewRef = useRef(view)
  const tilesRef = useRef(tiles)
  const tapRef = useRef(onCellTap)

  // Declared before the mount effect so the refs are current when the game is created.
  useEffect(() => {
    viewRef.current = view
    handleRef.current?.setView(view)
  }, [view])

  useEffect(() => {
    tilesRef.current = tiles
    handleRef.current?.setTiles(tiles)
  }, [tiles])

  useEffect(() => {
    tapRef.current = onCellTap
  }, [onCellTap])

  const { width, height } = view
  useEffect(() => {
    let cancelled = false
    void import('./phaser/create-board-game').then(({ createBoardGame }) => {
      const container = containerRef.current
      if (cancelled || !container) return
      const handle = createBoardGame(container, viewRef.current, {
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
  }, [width, height])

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
