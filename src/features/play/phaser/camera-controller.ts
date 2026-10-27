import type Phaser from 'phaser'

export const CELL_SIZE = 48
const MIN_ZOOM = 0.2
const MAX_ZOOM = 3
const KEY_PAN_PX = 40
const KEY_ZOOM_FACTOR = 1.2
const FIT_MARGIN_PX = 24

/**
 * Pan and zoom for the board camera (DESIGN.md, Locked):
 * - touch: one-finger drag pans, two-finger pinch zooms and pans
 * - mouse: drag pans, wheel zooms at the pointer
 * - keyboard: arrows / WASD pan, + / - zoom, 0 fits the board
 */
export class BoardCameraController {
  private readonly camera: Phaser.Cameras.Scene2D.Camera
  private readonly worldWidth: number
  private readonly worldHeight: number
  /** While true the board is re-fitted on resize; user input turns it off. */
  private autoFit = true
  private pinch: { distance: number; x: number; y: number } | null = null

  constructor(
    private readonly scene: Phaser.Scene,
    boardWidthCells: number,
    boardHeightCells: number,
  ) {
    this.camera = scene.cameras.main
    this.worldWidth = boardWidthCells * CELL_SIZE
    this.worldHeight = boardHeightCells * CELL_SIZE
  }

  attach(): void {
    const { input } = this.scene
    input.addPointer(1) // second touch pointer for pinch
    input.on('pointermove', this.onPointerMove)
    input.on('wheel', this.onWheel)
    input.keyboard?.on('keydown', this.onKeyDown)
    this.scene.events.on('update', this.onUpdate)
    this.scene.scale.on('resize', this.onResize)
    this.fit()
  }

  destroy(): void {
    const { input } = this.scene
    input.off('pointermove', this.onPointerMove)
    input.off('wheel', this.onWheel)
    input.keyboard?.off('keydown', this.onKeyDown)
    this.scene.events.off('update', this.onUpdate)
    this.scene.scale.off('resize', this.onResize)
  }

  zoomIn(): void {
    this.zoomBy(KEY_ZOOM_FACTOR)
  }

  zoomOut(): void {
    this.zoomBy(1 / KEY_ZOOM_FACTOR)
  }

  /** Fits the whole board in view and re-enables auto-fit on resize. */
  fit(): void {
    this.autoFit = true
    const { width, height } = this.camera
    const zoom = Math.min(
      (width - FIT_MARGIN_PX * 2) / this.worldWidth,
      (height - FIT_MARGIN_PX * 2) / this.worldHeight,
    )
    this.camera.setZoom(clamp(zoom, MIN_ZOOM, MAX_ZOOM))
    this.centerOn(this.worldWidth / 2, this.worldHeight / 2)
  }

  /** Zoom by `factor`, keeping the world point under (screenX, screenY) fixed. */
  zoomBy(factor: number, screenX?: number, screenY?: number): void {
    this.autoFit = false
    const { camera } = this
    const px = screenX ?? camera.width / 2
    const py = screenY ?? camera.height / 2
    const oldZoom = camera.zoom
    const newZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM)
    // The camera zooms around its centre: world = scroll + size/2 + (screen - size/2) / zoom
    const worldX = camera.scrollX + camera.width / 2 + (px - camera.width / 2) / oldZoom
    const worldY = camera.scrollY + camera.height / 2 + (py - camera.height / 2) / oldZoom
    camera.setZoom(newZoom)
    camera.setScroll(
      worldX - camera.width / 2 - (px - camera.width / 2) / newZoom,
      worldY - camera.height / 2 - (py - camera.height / 2) / newZoom,
    )
    this.clampToBoard()
  }

  /** Pan by a distance in screen pixels. */
  panBy(screenDx: number, screenDy: number): void {
    this.autoFit = false
    this.camera.setScroll(
      this.camera.scrollX + screenDx / this.camera.zoom,
      this.camera.scrollY + screenDy / this.camera.zoom,
    )
    this.clampToBoard()
  }

  private centerOn(worldX: number, worldY: number): void {
    this.camera.setScroll(worldX - this.camera.width / 2, worldY - this.camera.height / 2)
  }

  /** Keeps the view centre inside the board so it cannot be lost off-screen. */
  private clampToBoard(): void {
    const { camera } = this
    const cx = clamp(camera.scrollX + camera.width / 2, 0, this.worldWidth)
    const cy = clamp(camera.scrollY + camera.height / 2, 0, this.worldHeight)
    this.centerOn(cx, cy)
  }

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    const { pointer1, pointer2 } = this.scene.input
    if (!pointer.isDown || (pointer1.isDown && pointer2.isDown)) return
    this.panBy(-(pointer.x - pointer.prevPosition.x), -(pointer.y - pointer.prevPosition.y))
  }

  private readonly onWheel = (
    pointer: Phaser.Input.Pointer,
    _over: unknown,
    _dx: number,
    dy: number,
  ): void => {
    this.zoomBy(Math.exp(-dy * 0.0015), pointer.x, pointer.y)
  }

  private readonly onUpdate = (): void => {
    const { pointer1, pointer2 } = this.scene.input
    if (!(pointer1.isDown && pointer2.isDown)) {
      this.pinch = null
      return
    }
    const distance = Math.hypot(pointer1.x - pointer2.x, pointer1.y - pointer2.y)
    const x = (pointer1.x + pointer2.x) / 2
    const y = (pointer1.y + pointer2.y) / 2
    if (this.pinch && this.pinch.distance > 0) {
      this.zoomBy(distance / this.pinch.distance, x, y)
      this.panBy(-(x - this.pinch.x), -(y - this.pinch.y))
    }
    this.pinch = { distance, x, y }
  }

  private readonly onResize = (): void => {
    if (this.autoFit) this.fit()
    else this.clampToBoard()
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target
    if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    switch (event.key) {
      case 'ArrowLeft':
      case 'a':
        this.panBy(-KEY_PAN_PX, 0)
        break
      case 'ArrowRight':
      case 'd':
        this.panBy(KEY_PAN_PX, 0)
        break
      case 'ArrowUp':
      case 'w':
        this.panBy(0, -KEY_PAN_PX)
        break
      case 'ArrowDown':
      case 's':
        this.panBy(0, KEY_PAN_PX)
        break
      case '+':
      case '=':
        this.zoomIn()
        break
      case '-':
        this.zoomOut()
        break
      case '0':
        this.fit()
        break
      default:
        return
    }
    event.preventDefault()
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
