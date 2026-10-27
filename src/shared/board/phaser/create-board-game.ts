import Phaser from 'phaser'
import { BoardScene } from './board-scene'
import type { BoardTiles, BoardView } from './board-view'

/** What the React side can do to the board. Hides every Phaser type. */
export interface BoardGameHandle {
  zoomIn(): void
  zoomOut(): void
  fit(): void
  /** Shows committed letters and this turn's staged tiles. */
  setTiles(tiles: BoardTiles): void
  /** Redraws the cells in place. The board size must not change (create a new game for that). */
  setView(view: BoardView): void
  destroy(): void
}

export interface BoardGameOptions {
  /** Called with board coordinates when a cell is tapped (not dragged). */
  onCellTap?: (x: number, y: number) => void
}

/** Loaded lazily (dynamic import) so Phaser never runs during prerender. */
export function createBoardGame(
  parent: HTMLElement,
  view: BoardView,
  options: BoardGameOptions = {},
): BoardGameHandle {
  const scene = new BoardScene(view, options)
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    transparent: true,
    banner: false,
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: Math.max(parent.clientWidth, 1),
      height: Math.max(parent.clientHeight, 1),
    },
    scene,
  })

  return {
    zoomIn: () => scene.controller?.zoomIn(),
    zoomOut: () => scene.controller?.zoomOut(),
    fit: () => scene.controller?.fit(),
    setTiles: (tiles) => scene.setTiles(tiles),
    setView: (next) => scene.setView(next),
    destroy: () => game.destroy(true),
  }
}
