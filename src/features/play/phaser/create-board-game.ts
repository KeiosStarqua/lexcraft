import Phaser from 'phaser'
import { BoardScene } from './board-scene'
import type { BoardView } from './board-view'

/** What the React side can do to the board. Hides every Phaser type. */
export interface BoardGameHandle {
  zoomIn(): void
  zoomOut(): void
  fit(): void
  destroy(): void
}

/** Loaded lazily (dynamic import) so Phaser never runs during prerender. */
export function createBoardGame(parent: HTMLElement, view: BoardView): BoardGameHandle {
  const scene = new BoardScene(view)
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
    destroy: () => game.destroy(true),
  }
}
