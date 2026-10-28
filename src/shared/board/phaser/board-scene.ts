import Phaser from 'phaser'
import type { BoardTiles, BoardView } from './board-view'
import { BoardCameraController, CELL_SIZE } from './camera-controller'

export const BOARD_SCENE_KEY = 'board'
const GRID_LINE_COLOR = 0x78716c
const FONT_FAMILY = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
/** Text is rasterised at this scale so letters stay sharp at the maximum zoom. */
const TEXT_RESOLUTION = 3
const TILE_INSET = 3

const COMMITTED = { fill: 0xfafaf9, border: 0x57534e, text: '#1c1917' }
const PENDING = { fill: 0xfde047, border: 0x0284c7, text: '#1c1917' }
const MARK_OK = 0x16a34a
const MARK_WRONG = 0xdc2626
const CURSOR_COLOR = 0x0284c7
const DEFAULT_HIGHLIGHT_ALPHA = 0.35
/** Draw order: cells and marks (0), tile layer, tile letters, then entry numbers on top. */
const TILE_DEPTH = 10
const TILE_TEXT_DEPTH = 11
const CORNER_DEPTH = 12

/** A finger or mouse press counts as a tap when it barely moves and is short. */
const TAP_SLOP_PX = 10
const TAP_MAX_MS = 600

export interface BoardSceneOptions {
  /** Called with board coordinates when a cell is tapped (not dragged). */
  onCellTap?: (x: number, y: number) => void
}

/**
 * Draws the board: static cells and marks once, letters and staged tiles on
 * every `setTiles`. Owns the camera controller and cell tap detection.
 */
export class BoardScene extends Phaser.Scene {
  controller: BoardCameraController | null = null
  private tiles: BoardTiles | null = null
  private ready = false
  private tileGraphics: Phaser.GameObjects.Graphics | null = null
  private tileTexts: Phaser.GameObjects.Text[] = []
  private boardGraphics: Phaser.GameObjects.Graphics | null = null
  /** Cell marks by cell index, kept so a redraw only touches cells that changed. */
  private markTexts = new Map<number, { label: string; fill: number; text: Phaser.GameObjects.Text }>()
  /** Corner labels (optional `BoardView.cornerLabels`) by cell index, same reuse as `markTexts`. */
  private cornerTexts = new Map<number, { label: string; fill: number; text: Phaser.GameObjects.Text }>()
  private multiTouch = false

  constructor(
    private view: BoardView,
    private readonly options: BoardSceneOptions = {},
  ) {
    super(BOARD_SCENE_KEY)
  }

  create(): void {
    this.boardGraphics = this.add.graphics()
    this.drawBoard()

    this.tileGraphics = this.add.graphics().setDepth(TILE_DEPTH)

    this.controller = new BoardCameraController(this, this.view.width, this.view.height)
    this.controller.attach()
    this.input.on('pointerdown', this.onPointerDown)
    this.input.on('pointerup', this.onPointerUp)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.onPointerDown)
      this.input.off('pointerup', this.onPointerUp)
      this.controller?.destroy()
      this.controller = null
      this.markTexts.clear()
      this.cornerTexts.clear()
      this.ready = false
    })

    this.ready = true
    this.drawTiles()
  }

  /** Redraws the cells of a board of the same size; safe to call before the scene is created. */
  setView(view: BoardView): void {
    if (view.width !== this.view.width || view.height !== this.view.height) {
      throw new RangeError('setView cannot change the board size')
    }
    this.view = view
    if (this.ready) this.drawBoard()
  }

  /** Draws cell fills, grid lines and marks. Marks are only rebuilt for cells that changed. */
  private drawBoard(): void {
    const graphics = this.boardGraphics
    if (!graphics) return
    const { width, height, fills, labels } = this.view
    graphics.clear()

    fills.forEach((fill, index) => {
      const x = (index % width) * CELL_SIZE
      const y = Math.floor(index / width) * CELL_SIZE
      graphics.fillStyle(fill, 1).fillRect(x, y, CELL_SIZE, CELL_SIZE)
    })

    for (const highlight of this.view.highlights ?? []) {
      graphics.fillStyle(highlight.color, highlight.alpha ?? DEFAULT_HIGHLIGHT_ALPHA)
      for (const index of highlight.cells) {
        graphics.fillRect((index % width) * CELL_SIZE, Math.floor(index / width) * CELL_SIZE, CELL_SIZE, CELL_SIZE)
      }
    }

    graphics.lineStyle(1, GRID_LINE_COLOR, 0.8)
    for (let col = 0; col <= width; col += 1) {
      graphics.lineBetween(col * CELL_SIZE, 0, col * CELL_SIZE, height * CELL_SIZE)
    }
    for (let row = 0; row <= height; row += 1) {
      graphics.lineBetween(0, row * CELL_SIZE, width * CELL_SIZE, row * CELL_SIZE)
    }

    labels.forEach((label, index) => {
      const fill = fills[index] ?? 0xffffff
      const existing = this.markTexts.get(index)
      if (existing && existing.label === label && existing.fill === fill) return
      existing?.text.destroy()
      this.markTexts.delete(index)
      if (label === '') return
      const text = this.add
        .text(
          ((index % width) + 0.5) * CELL_SIZE,
          (Math.floor(index / width) + 0.5) * CELL_SIZE,
          label,
          {
            fontFamily: FONT_FAMILY,
            fontSize: '15px',
            fontStyle: 'bold',
            color: isDark(fill) ? '#fafaf9' : '#292524',
            // Set in the style (not setResolution) so the frame size follows it.
            resolution: TEXT_RESOLUTION,
          },
        )
        .setOrigin(0.5)
      // Marks sit above the cells but below letters (the tile layer is added later and drawn on top).
      this.children.sendToBack(text)
      this.markTexts.set(index, { label, fill, text })
    })

    const corners = this.view.cornerLabels
    for (let index = 0; index < fills.length; index += 1) {
      const label = corners?.[index] ?? ''
      const fill = fills[index] ?? 0xffffff
      const existing = this.cornerTexts.get(index)
      if (existing && existing.label === label && existing.fill === fill) continue
      existing?.text.destroy()
      this.cornerTexts.delete(index)
      if (label === '') continue
      const text = this.add
        .text((index % width) * CELL_SIZE + 3, Math.floor(index / width) * CELL_SIZE + 2, label, {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: 'bold',
          color: isDark(fill) ? '#fafaf9' : '#292524',
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0, 0)
        // Above the tile layer, so entry numbers stay readable once a cell is filled.
        .setDepth(CORNER_DEPTH)
      this.cornerTexts.set(index, { label, fill, text })
    }
    // Keep the cell graphics under the marks.
    this.children.sendToBack(graphics)
  }

  /** Replaces the letters and staged tiles; safe to call before the scene is created. */
  setTiles(tiles: BoardTiles): void {
    this.tiles = tiles
    if (this.ready) this.drawTiles()
  }

  private drawTiles(): void {
    const graphics = this.tileGraphics
    const tiles = this.tiles
    if (!graphics || !tiles) return
    graphics.clear()
    for (const text of this.tileTexts) text.destroy()
    this.tileTexts = []

    const { width } = this.view
    const draw = (
      x: number,
      y: number,
      letter: string,
      style: typeof COMMITTED,
      border: number,
      value?: number | null,
    ) => {
      const left = x * CELL_SIZE + TILE_INSET
      const top = y * CELL_SIZE + TILE_INSET
      const size = CELL_SIZE - TILE_INSET * 2
      graphics.fillStyle(style.fill, 1).fillRoundedRect(left, top, size, size, 5)
      graphics.lineStyle(border, style.border, 1).strokeRoundedRect(left, top, size, size, 5)
      this.tileTexts.push(
        this.add
          .text((x + 0.5) * CELL_SIZE, (y + 0.5) * CELL_SIZE, letter, {
            fontFamily: FONT_FAMILY,
            fontSize: '28px',
            fontStyle: 'bold',
            color: style.text,
            resolution: TEXT_RESOLUTION,
          })
          .setOrigin(0.5)
          .setDepth(TILE_TEXT_DEPTH),
      )
      if (value !== undefined && value !== null) {
        this.tileTexts.push(
          this.add
            .text((x + 1) * CELL_SIZE - TILE_INSET - 3, (y + 1) * CELL_SIZE - TILE_INSET - 2, String(value), {
              fontFamily: FONT_FAMILY,
              fontSize: '11px',
              fontStyle: 'bold',
              color: style.text,
              resolution: TEXT_RESOLUTION,
            })
            .setOrigin(1, 1)
            .setDepth(TILE_TEXT_DEPTH),
        )
      }
    }

    tiles.letters.forEach((letter, index) => {
      if (letter !== null) {
        draw(index % width, Math.floor(index / width), letter, COMMITTED, 1, tiles.values?.[index])
      }
    })
    for (const tile of tiles.pending) draw(tile.x, tile.y, tile.letter, PENDING, 3, tile.value)

    tiles.marks?.forEach((mark, index) => {
      if (mark === null || mark === undefined) return
      const left = (index % width) * CELL_SIZE
      const top = Math.floor(index / width) * CELL_SIZE
      graphics.lineStyle(3, mark === 'ok' ? MARK_OK : MARK_WRONG, 1)
      graphics.strokeRect(left + 1.5, top + 1.5, CELL_SIZE - 3, CELL_SIZE - 3)
      if (mark === 'wrong') graphics.lineBetween(left + 4, top + CELL_SIZE - 4, left + CELL_SIZE - 4, top + 4)
    })
    if (tiles.cursor) {
      graphics.lineStyle(3, CURSOR_COLOR, 1)
      graphics.strokeRect(tiles.cursor.x * CELL_SIZE + 2, tiles.cursor.y * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4)
    }
  }

  private readonly onPointerDown = (): void => {
    const { pointer1, pointer2 } = this.input
    if (pointer1.isDown && pointer2.isDown) this.multiTouch = true
  }

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    const isTap =
      !this.multiTouch && pointer.getDistance() < TAP_SLOP_PX && pointer.getDuration() < TAP_MAX_MS
    const { pointer1, pointer2 } = this.input
    if (!pointer1.isDown && !pointer2.isDown) this.multiTouch = false
    if (!isTap) return
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
    const x = Math.floor(world.x / CELL_SIZE)
    const y = Math.floor(world.y / CELL_SIZE)
    if (x < 0 || y < 0 || x >= this.view.width || y >= this.view.height) return
    this.options.onCellTap?.(x, y)
  }
}

/** Rough perceived brightness test, to pick a readable mark colour. */
function isDark(fill: number): boolean {
  const r = (fill >> 16) & 0xff
  const g = (fill >> 8) & 0xff
  const b = fill & 0xff
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}
