import {
  isStartCell,
  letterFactor,
  wordFactor,
  type Board,
  type CellTypeDefinition,
  type CellTypeRegistry,
} from '@/core'

/**
 * Renderer-facing description of a board: just sizes, colours and cell labels.
 * It keeps the Phaser code free of rules and cell-type logic.
 */
export interface BoardView {
  readonly width: number
  readonly height: number
  /** Row-major fill colours as 0xRRGGBB numbers. */
  readonly fills: readonly number[]
  /** Row-major short cell marks ("2L", "3W", "★"; empty for plain), so colour is not the only cue. */
  readonly labels: readonly string[]
  /**
   * Optional row-major small numbers in the top-left corner of a cell (empty =
   * none), e.g. crossword entry numbers. (Named `cornerLabels` because
   * `labels` is already the centre cell mark.)
   */
  readonly cornerLabels?: readonly string[]
  /** Optional tinted cell sets drawn over the fills, e.g. the selected crossword entry. */
  readonly highlights?: readonly CellHighlight[]
}

/** A set of cells tinted with one colour. */
export interface CellHighlight {
  /** Row-major cell indexes (`y * width + x`). */
  readonly cells: readonly number[]
  /** 0xRRGGBB. */
  readonly color: number
  /** 0–1, default 0.35. */
  readonly alpha?: number
}

/** Overlay on a committed letter's cell, e.g. the result of a crossword check. */
export type CellMark = 'ok' | 'wrong'

/** A tile staged this turn, drawn in a distinct style until it is committed. */
export interface PendingTileView {
  readonly x: number
  readonly y: number
  readonly letter: string
  /** Optional per-letter points, drawn as a small subscript. */
  readonly value?: number
}

/** The changing part of the board: committed letters plus this turn's staged tiles. */
export interface BoardTiles {
  /** Row-major committed letters (`null` = empty), same indexing as the view. */
  readonly letters: readonly (string | null)[]
  readonly pending: readonly PendingTileView[]
  /** Optional row-major per-letter points of the committed letters (`null` = none), drawn as subscripts. */
  readonly values?: readonly (number | null)[]
  /** Optional row-major overlays on cells (`null` = none), e.g. check results. */
  readonly marks?: readonly (CellMark | null)[]
  /**
   * Optional cell-select cursor: the cell is outlined. Taps are reported for
   * every cell either way, so a pack can use the board as a selector (crossword)
   * as well as a placement target.
   */
  readonly cursor?: { readonly x: number; readonly y: number } | null
}

export function cellLabel(type: CellTypeDefinition): string {
  const parts: string[] = []
  if (isStartCell(type)) parts.push('★')
  const letter = letterFactor(type)
  if (letter > 1) parts.push(`${letter}L`)
  const word = wordFactor(type)
  if (word > 1) parts.push(`${word}W`)
  return parts.join(' ')
}

export function toBoardView(board: Board, registry: CellTypeRegistry): BoardView {
  return {
    width: board.width,
    height: board.height,
    fills: board.cells.map((id) => Number.parseInt(registry.get(id).color.replace('#', ''), 16)),
    labels: board.cells.map((id) => cellLabel(registry.get(id))),
  }
}
