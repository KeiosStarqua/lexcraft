import { useMemo } from 'react'
import { createDefaultCellTypeRegistry, type Board } from '@/core'
import { toBoardView, useBoardGame, ZoomControls, type BoardTiles } from '@/shared/board'

/** The editor has no letters; this stays the same object so the board never redraws tiles. */
const NO_TILES: BoardTiles = { letters: [], pending: [] }

interface EditorBoardProps {
  board: Board
  onCellTap: (x: number, y: number) => void
}

/**
 * The same Phaser board as the game, in edit mode: a tap reports the cell (the
 * page paints it), dragging pans, pinch and wheel zoom. Cell changes redraw in
 * place and keep the camera; a size change refits it.
 */
export function EditorBoard({ board, onCellTap }: EditorBoardProps) {
  const view = useMemo(() => toBoardView(board, createDefaultCellTypeRegistry()), [board])
  const { containerRef, controls } = useBoardGame(view, NO_TILES, onCellTap)

  return (
    <div className="relative h-[45dvh] min-h-64 overflow-hidden rounded-xl border border-border bg-board-background">
      <div
        ref={containerRef}
        role="application"
        aria-label={`Board being edited, ${board.width} by ${board.height}. Tap a cell to paint it with the selected cell type. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
        tabIndex={0}
        className="absolute inset-0 touch-none outline-none [&>canvas]:block"
      />
      <ZoomControls controls={controls} />
    </div>
  )
}
