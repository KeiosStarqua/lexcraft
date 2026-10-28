import {
  crosswordPack,
  type CrosswordDirection,
  type CrosswordMove,
  type CrosswordPackState,
  type CrosswordSession,
  type CrosswordSlot,
  type MoveEvent,
  type PackEnv,
  type SessionSetup,
} from '@/core'

/** The selected cell and the direction the next letter flows in. UI state, not pack state. */
export interface Cursor {
  readonly x: number
  readonly y: number
  readonly dir: CrosswordDirection
}

/** The Crossword UI session: the engine state plus the cursor and the last feedback. */
export interface CrosswordUiSession {
  readonly game: CrosswordSession
  readonly cursor: Cursor
  /** Plain-language reason the last action failed. */
  readonly error: string | null
  /** Summary of the last committed check or reveal. */
  readonly lastMove: string | null
}

export type CrosswordAction =
  | { readonly type: 'tap-cell'; readonly x: number; readonly y: number }
  | { readonly type: 'letter'; readonly letter: string }
  | { readonly type: 'backspace' }
  | { readonly type: 'move'; readonly dx: -1 | 0 | 1; readonly dy: -1 | 0 | 1 }
  | { readonly type: 'toggle-dir' }
  | { readonly type: 'step-clue'; readonly delta: 1 | -1 }
  | { readonly type: 'select-clue'; readonly dir: CrosswordDirection; readonly number: number }
  | { readonly type: 'check'; readonly scope: 'cell' | 'entry' | 'grid' }
  | { readonly type: 'reveal'; readonly scope: 'cell' | 'entry' }
  | { readonly type: 'restart' }

const cellIndex = (pack: CrosswordPackState, x: number, y: number): number => y * pack.puzzle.width + x

/** The slot index through a cell in one direction (`null` = none). */
function slotIndexAt(pack: CrosswordPackState, x: number, y: number, dir: CrosswordDirection): number | null {
  const index = cellIndex(pack, x, y)
  return (dir === 'across' ? pack.grid.acrossAt : pack.grid.downAt)[index] ?? null
}

/** The entry the cursor is in. */
export function cursorSlotIndex(pack: CrosswordPackState, cursor: Cursor): number | null {
  return slotIndexAt(pack, cursor.x, cursor.y, cursor.dir)
}

export function cursorSlot(pack: CrosswordPackState, cursor: Cursor): CrosswordSlot | undefined {
  const index = cursorSlotIndex(pack, cursor)
  return index === null ? undefined : pack.grid.slots[index]
}

const otherDir = (dir: CrosswordDirection): CrosswordDirection => (dir === 'across' ? 'down' : 'across')

/** The cursor on a slot, at its first cell still to fill (else its first cell). */
function cursorInSlot(pack: CrosswordPackState, slot: CrosswordSlot): Cursor {
  const open = slot.cells.find((cell) => pack.entries[cell] === null && !pack.revealed[cell])
  const cell = open ?? slot.cells[0] ?? 0
  return { x: cell % pack.puzzle.width, y: Math.floor(cell / pack.puzzle.width), dir: slot.dir }
}

export function createSession(setup: SessionSetup, env: PackEnv): CrosswordUiSession {
  const game = crosswordPack.createState(setup, env)
  const first = game.pack.grid.slots[0]
  const cursor: Cursor = first ? cursorInSlot(game.pack, first) : { x: 0, y: 0, dir: 'across' }
  return { game, cursor, error: null, lastMove: null }
}

/** Plain-language summary of a move's events (check results; typing is silent). */
export function crosswordMessages(events: readonly MoveEvent[]): string {
  const lines: string[] = []
  for (const event of events) {
    if (event.type === 'checked') {
      const where = event.scope === 'cell' ? 'Letter' : event.scope === 'entry' ? 'Word' : 'Puzzle'
      lines.push(
        event.wrong === 0
          ? `${where} checked: every letter you entered is correct.`
          : `${where} checked: ${event.wrong} wrong ${event.wrong === 1 ? 'letter' : 'letters'} marked.`,
      )
    } else if (event.type === 'finished') {
      lines.push('Solved!')
    }
  }
  return lines.join(' ')
}

const fail = (session: CrosswordUiSession, error: string): CrosswordUiSession => ({ ...session, error })

/** Applies a move and keeps the cursor; a rejected move becomes the error message. */
function run(
  session: CrosswordUiSession,
  move: CrosswordMove,
  cursor: Cursor = session.cursor,
  summarize = true,
): CrosswordUiSession {
  const outcome = crosswordPack.applyMove(session.game, move)
  if (!outcome.ok) return fail(session, outcome.error.message)
  return {
    game: outcome.state,
    cursor,
    error: null,
    lastMove: summarize ? crosswordMessages(outcome.events) || null : null,
  }
}

/** The editable cell a typed letter lands in: the cursor cell, or the next open one in the entry if it is revealed. */
function writableCell(session: CrosswordUiSession): number | null {
  const { pack } = session.game
  const here = cellIndex(pack, session.cursor.x, session.cursor.y)
  if (!pack.revealed[here]) return here
  const slot = cursorSlot(pack, session.cursor)
  if (slot === undefined) return null
  return slot.cells.slice(slot.cells.indexOf(here) + 1).find((cell) => !pack.revealed[cell]) ?? null
}

function neighbourInSlot(session: CrosswordUiSession, offset: 1 | -1): number | null {
  const { pack } = session.game
  const slot = cursorSlot(pack, session.cursor)
  if (slot === undefined) return null
  const at = slot.cells.indexOf(cellIndex(pack, session.cursor.x, session.cursor.y))
  return slot.cells[at + offset] ?? null
}

const cursorAt = (pack: CrosswordPackState, cell: number, dir: CrosswordDirection): Cursor => ({
  x: cell % pack.puzzle.width,
  y: Math.floor(cell / pack.puzzle.width),
  dir,
})

export function sessionReducer(session: CrosswordUiSession, action: CrosswordAction): CrosswordUiSession {
  const { game, cursor } = session
  const { pack } = game
  if (action.type === 'restart') {
    return createSession(game.setup, pack.env)
  }
  if (game.status === 'finished') return session

  switch (action.type) {
    case 'tap-cell': {
      const { x, y } = action
      if (x < 0 || y < 0 || x >= pack.puzzle.width || y >= pack.puzzle.height) return session
      if (pack.solution[cellIndex(pack, x, y)] === null) return session
      const same = x === cursor.x && y === cursor.y
      const wanted = same ? otherDir(cursor.dir) : cursor.dir
      const dir = slotIndexAt(pack, x, y, wanted) !== null ? wanted : otherDir(wanted)
      return { ...session, cursor: { x, y, dir }, error: null }
    }
    case 'toggle-dir': {
      const dir = otherDir(cursor.dir)
      if (slotIndexAt(pack, cursor.x, cursor.y, dir) === null) return session
      return { ...session, cursor: { ...cursor, dir }, error: null }
    }
    case 'letter': {
      const target = writableCell(session)
      if (target === null) return fail(session, 'Those letters were revealed and cannot be changed')
      const x = target % pack.puzzle.width
      const y = Math.floor(target / pack.puzzle.width)
      const next = neighbourInCell(pack, target, cursor.dir)
      const moved = next === null ? cursorAt(pack, target, cursor.dir) : cursorAt(pack, next, cursor.dir)
      return run(session, { kind: 'set-letter', x, y, letter: action.letter }, moved, false)
    }
    case 'backspace': {
      const here = cellIndex(pack, cursor.x, cursor.y)
      if (pack.entries[here] !== null && !pack.revealed[here]) {
        return run(session, { kind: 'set-letter', x: cursor.x, y: cursor.y, letter: null }, cursor, false)
      }
      const previous = neighbourInSlot(session, -1)
      if (previous === null) return session
      const moved = cursorAt(pack, previous, cursor.dir)
      if (pack.entries[previous] === null || pack.revealed[previous]) return { ...session, cursor: moved, error: null }
      return run(session, { kind: 'set-letter', x: moved.x, y: moved.y, letter: null }, moved, false)
    }
    case 'move': {
      let x = cursor.x + action.dx
      let y = cursor.y + action.dy
      while (x >= 0 && y >= 0 && x < pack.puzzle.width && y < pack.puzzle.height) {
        if (pack.solution[cellIndex(pack, x, y)] !== null) {
          const axis: CrosswordDirection = action.dx !== 0 ? 'across' : 'down'
          const dir = slotIndexAt(pack, x, y, axis) !== null ? axis : slotIndexAt(pack, x, y, cursor.dir) !== null ? cursor.dir : otherDir(cursor.dir)
          return { ...session, cursor: { x, y, dir }, error: null }
        }
        x += action.dx
        y += action.dy
      }
      return session
    }
    case 'step-clue': {
      const slots = pack.grid.slots
      if (slots.length === 0) return session
      const current = cursorSlotIndex(pack, cursor) ?? 0
      const target = slots[(current + action.delta + slots.length) % slots.length]
      return target ? { ...session, cursor: cursorInSlot(pack, target), error: null } : session
    }
    case 'select-clue': {
      const target = pack.grid.slots.find((slot) => slot.dir === action.dir && slot.number === action.number)
      return target ? { ...session, cursor: cursorInSlot(pack, target), error: null } : session
    }
    case 'check':
      return run(session, { kind: 'check', scope: action.scope, x: cursor.x, y: cursor.y, dir: cursor.dir })
    case 'reveal':
      return run(session, { kind: 'reveal', scope: action.scope, x: cursor.x, y: cursor.y, dir: cursor.dir })
  }
}

/** The cell after `cell` in its entry of direction `dir` (`null` at the end of the entry). */
function neighbourInCell(pack: CrosswordPackState, cell: number, dir: CrosswordDirection): number | null {
  const slotIndex = (dir === 'across' ? pack.grid.acrossAt : pack.grid.downAt)[cell] ?? null
  if (slotIndex === null) return null
  const slot = pack.grid.slots[slotIndex]
  return slot?.cells[slot.cells.indexOf(cell) + 1] ?? null
}
