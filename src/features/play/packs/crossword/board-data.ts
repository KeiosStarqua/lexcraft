import { createDefaultCellTypeRegistry, type Board } from '@/core'
import { toBoardView, type BoardTiles, type BoardView } from '@/shared/board'
import { cursorSlot, type CrosswordUiSession } from './session'

/** Tints for the Phaser board (a tint plus the outline and numbers, so colour is never the only cue). */
const ENTRY_TINT = 0x93c5fd
const CURSOR_TINT = 0xfde047
const REVEALED_TINT = 0xc4b5fd

const registry = createDefaultCellTypeRegistry()
const MAX_CACHED = 64

/** Views per board object and per (entry, revealed cells), so a repeated state returns the same object. */
const views = new WeakMap<Board, Map<string, BoardView>>()

/** Static cells, entry numbers and the tinted entry / revealed cells for the Phaser board. */
export function crosswordBoardView(session: CrosswordUiSession): BoardView {
  const { pack, setup } = session.game
  const slot = cursorSlot(pack, session.cursor)
  const cursorCell = session.cursor.y * pack.puzzle.width + session.cursor.x
  const revealed = pack.revealed.flatMap((flag, index) => (flag ? [index] : []))
  const finished = session.game.status === 'finished'
  const key = `${finished ? 'done' : (slot?.cells.join('.') ?? '')}|${finished ? '' : cursorCell}|${revealed.join('.')}`

  let cache = views.get(setup.board)
  if (cache === undefined) {
    cache = new Map()
    views.set(setup.board, cache)
  }
  const cached = cache.get(key)
  if (cached !== undefined) return cached

  const base = toBoardView(setup.board, registry)
  const highlights = []
  if (!finished && slot !== undefined) highlights.push({ cells: slot.cells, color: ENTRY_TINT, alpha: 0.45 })
  if (revealed.length > 0) highlights.push({ cells: revealed, color: REVEALED_TINT, alpha: 0.5 })
  if (!finished) highlights.push({ cells: [cursorCell], color: CURSOR_TINT, alpha: 0.6 })
  const view: BoardView = {
    ...base,
    cornerLabels: pack.grid.numbers.map((number) => (number === null ? '' : String(number))),
    highlights,
  }
  if (cache.size >= MAX_CACHED) cache.clear()
  cache.set(key, view)
  return view
}

export function crosswordBoardTiles(session: CrosswordUiSession): BoardTiles {
  const { pack } = session.game
  return {
    letters: pack.entries,
    pending: [],
    marks: pack.marks,
    cursor: session.game.status === 'finished' ? null : { x: session.cursor.x, y: session.cursor.y },
  }
}
