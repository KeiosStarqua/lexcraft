import Phaser from 'phaser'
import type { BoardView } from './board-view'
import { BoardCameraController, CELL_SIZE } from './camera-controller'

export const BOARD_SCENE_KEY = 'board'
const GRID_LINE_COLOR = 0x78716c

/** Draws the board as a flat grid and owns the camera controller. */
export class BoardScene extends Phaser.Scene {
  controller: BoardCameraController | null = null

  constructor(private readonly view: BoardView) {
    super(BOARD_SCENE_KEY)
  }

  create(): void {
    const { width, height, fills } = this.view
    const graphics = this.add.graphics()

    fills.forEach((fill, index) => {
      const x = (index % width) * CELL_SIZE
      const y = Math.floor(index / width) * CELL_SIZE
      graphics.fillStyle(fill, 1).fillRect(x, y, CELL_SIZE, CELL_SIZE)
    })

    graphics.lineStyle(1, GRID_LINE_COLOR, 0.8)
    for (let col = 0; col <= width; col += 1) {
      graphics.lineBetween(col * CELL_SIZE, 0, col * CELL_SIZE, height * CELL_SIZE)
    }
    for (let row = 0; row <= height; row += 1) {
      graphics.lineBetween(0, row * CELL_SIZE, width * CELL_SIZE, row * CELL_SIZE)
    }

    this.controller = new BoardCameraController(this, width, height)
    this.controller.attach()
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.controller?.destroy()
      this.controller = null
    })
  }
}
