import { describe, expect, test } from 'bun:test'
import {
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  getCrosswordSample,
  type CrosswordDirection,
  type PackEnv,
  type SessionSetup,
} from '@/core'
import { crosswordBoardTiles, crosswordBoardView } from './board-data'
import { createSession, cursorSlot, sessionReducer, type CrosswordAction, type CrosswordUiSession } from './session'

const env = (): PackEnv => ({
  dictionary: createStubDictionary(),
  cellTypes: createDefaultCellTypeRegistry(),
  random: createSeededRandom(1),
})

const setup = (id: string): SessionSetup => ({
  pack: 'crossword',
  players: [{ name: 'Solo' }],
  languages: ['en'],
  board: { width: 15, height: 15, cells: Array.from({ length: 225 }, () => 'plain') },
  config: {},
  data: { puzzle: id },
})

const start = (id = 'mini-en-1') => createSession(setup(id), env())
const run = (session: CrosswordUiSession, ...actions: CrosswordAction[]) => actions.reduce(sessionReducer, session)
const type = (session: CrosswordUiSession, word: string) =>
  run(session, ...[...word].map((letter): CrosswordAction => ({ type: 'letter', letter })))
const at = (session: CrosswordUiSession) => `${session.cursor.x},${session.cursor.y},${session.cursor.dir}`

describe('crossword session', () => {
  test('starts on 1 Across at its first cell with the puzzle board', () => {
    const session = start()
    expect(at(session)).toBe('0,0,across')
    const slot = cursorSlot(session.game.pack, session.cursor)
    expect(slot && [slot.number, slot.dir, slot.length]).toEqual([1, 'across', 5])
    expect(session.game.setup.board.width).toBe(5)
  })

  test('tapping a cell selects it, tapping it again toggles the direction', () => {
    let session = run(start(), { type: 'tap-cell', x: 2, y: 2 })
    expect(at(session)).toBe('2,2,across')
    session = run(session, { type: 'tap-cell', x: 2, y: 2 })
    expect(at(session)).toBe('2,2,down')
    session = run(session, { type: 'tap-cell', x: 2, y: 2 })
    expect(at(session)).toBe('2,2,across')
  })

  test('a cell with one entry keeps that direction; a tap on a black cell does nothing', () => {
    // (0,1) is only in 1 Down; (1,2) is only in 4 Across.
    let session = run(start(), { type: 'tap-cell', x: 0, y: 1 })
    expect(at(session)).toBe('0,1,down')
    session = run(session, { type: 'tap-cell', x: 0, y: 1 })
    expect(at(session)).toBe('0,1,down')
    const before = session
    expect(run(session, { type: 'tap-cell', x: 1, y: 1 })).toBe(before)
    expect(run(session, { type: 'tap-cell', x: 9, y: 9 })).toBe(before)
  })

  test('typing writes uppercase letters and advances along the entry, stopping at its end', () => {
    let session = type(start(), 'crane')
    expect(session.game.pack.entries.slice(0, 5)).toEqual([...'CRANE'])
    expect(at(session)).toBe('4,0,across')
    session = type(session, 'x')
    expect(session.game.pack.entries[4]).toBe('X')
    expect(at(session)).toBe('4,0,across')
  })

  test('a letter outside the alphabet is rejected with a message and changes nothing', () => {
    const session = start()
    const next = run(session, { type: 'letter', letter: '4' })
    expect(next.game).toBe(session.game)
    expect(next.error).toContain('not a en puzzle letter')
    expect(run(next, { type: 'letter', letter: 'A' }).error).toBeNull()
  })

  test('backspace clears the cell, then steps back and clears the previous one', () => {
    let session = type(start(), 'cr')
    expect(at(session)).toBe('2,0,across')
    session = run(session, { type: 'backspace' })
    expect(session.game.pack.entries[1]).toBeNull()
    expect(at(session)).toBe('1,0,across')
    session = type(session, 'r')
    session = run(session, { type: 'tap-cell', x: 1, y: 0 }, { type: 'backspace' })
    expect(session.game.pack.entries[1]).toBeNull()
    expect(at(session)).toBe('1,0,across')
    // Cursor on an empty cell: step back and clear that one.
    session = run(session, { type: 'backspace' })
    expect(session.game.pack.entries[0]).toBeNull()
    expect(at(session)).toBe('0,0,across')
    // At the start of the entry with nothing to clear: nothing happens.
    expect(run(session, { type: 'backspace' })).toBe(session)
  })

  test('arrows skip black cells and stop at the edge of the grid', () => {
    let session = run(start(), { type: 'move', dx: 0, dy: 1 })
    expect(at(session)).toBe('0,1,down')
    // From (0,1) right is black (1,1): the arrow jumps to (2,1).
    session = run(session, { type: 'move', dx: 1, dy: 0 })
    expect(at(session)).toBe('2,1,down')
    // Nothing to the left of (0,0): the cursor stays.
    const first = start()
    expect(run(first, { type: 'move', dx: -1, dy: 0 })).toBe(first)
  })

  test('next and previous clue wrap around across then down and land on the first empty cell', () => {
    let session = type(start(), 'cr')
    session = run(session, { type: 'step-clue', delta: 1 })
    expect(at(session)).toBe('0,2,across') // 4 Across
    session = run(session, { type: 'step-clue', delta: 1 }, { type: 'step-clue', delta: 1 })
    expect(at(session)).toBe('0,1,down') // 1 Down, first open cell (C is typed)
    session = run(session, { type: 'step-clue', delta: -1 })
    expect(at(session)).toBe('0,4,across') // 5 Across
    // From the very first clue backwards wraps to the last (3 Down).
    expect(at(run(start(), { type: 'step-clue', delta: -1 }))).toBe('4,0,down')
    // 1 Across with C and R written: next time we come back it lands on the third cell.
    const back = run(session, { type: 'select-clue', dir: 'across', number: 1 })
    expect(at(back)).toBe('2,0,across')
  })

  test('select-clue jumps to a clue, an unknown clue is ignored', () => {
    const session = run(start(), { type: 'select-clue', dir: 'down', number: 3 })
    expect(at(session)).toBe('4,0,down')
    expect(run(session, { type: 'select-clue', dir: 'down', number: 99 })).toBe(session)
  })

  test('check marks the typed letters and says how many are wrong', () => {
    const session = run(type(start(), 'cxa'), { type: 'tap-cell', x: 0, y: 0 }, { type: 'check', scope: 'entry' })
    expect(session.game.pack.marks.slice(0, 3)).toEqual(['ok', 'wrong', 'ok'])
    expect(session.game.pack.checksUsed).toBe(1)
    expect(session.lastMove).toBe('Word checked: 1 wrong letter marked.')
    expect(run(session, { type: 'check', scope: 'cell' }).lastMove).toBe('Letter checked: every letter you entered is correct.')
  })

  test('check with nothing typed explains itself and costs nothing', () => {
    const session = run(start(), { type: 'check', scope: 'grid' })
    expect(session.error).toContain('Nothing to check')
    expect(session.game.pack.checksUsed).toBe(0)
  })

  test('reveal fills and locks; typing over a revealed cell moves on to the next open one', () => {
    let session = run(start(), { type: 'reveal', scope: 'cell' })
    expect(session.game.pack.entries[0]).toBe('C')
    session = run(session, { type: 'letter', letter: 'z' })
    // The cursor was on the revealed cell: the letter lands in the next cell.
    expect(session.game.pack.entries.slice(0, 2)).toEqual(['C', 'Z'])
    // A revealed entry cannot take letters at all.
    session = run(start(), { type: 'reveal', scope: 'entry' })
    const refused = run(session, { type: 'letter', letter: 'a' })
    expect(refused.error).toContain('revealed')
    expect(refused.game).toBe(session.game)
  })

  test('solving the grid finishes the session; further input is ignored; restart starts over', () => {
    const clues: [CrosswordDirection, number][] = [['across', 1], ['across', 4], ['across', 5], ['down', 1], ['down', 2], ['down', 3]]
    const solved = run(
      start(),
      ...clues.flatMap(([dir, number]): CrosswordAction[] => [
        { type: 'select-clue', dir, number },
        { type: 'reveal', scope: 'entry' },
      ]),
    )
    expect(solved.game.status).toBe('finished')
    expect(run(solved, { type: 'letter', letter: 'a' })).toBe(solved)
    expect(run(solved, { type: 'tap-cell', x: 0, y: 0 })).toBe(solved)
    expect(crosswordBoardTiles(solved).cursor).toBeNull()
    const again = run(solved, { type: 'restart' })
    expect(again.game.status).toBe('in-progress')
    expect(again.game.pack.entries.every((letter) => letter === null)).toBe(true)
    expect(again.game.pack.checksUsed).toBe(0)
  })

  test('vi: the 29-letter alphabet is typed and checked', () => {
    let session = createSession({ ...setup('mini-vi-1'), languages: ['vi'] }, env())
    session = type(session, 'thanh')
    expect(session.game.pack.entries.slice(0, 5)).toEqual([...'THANH'])
    session = run(session, { type: 'tap-cell', x: 4, y: 1 }, { type: 'letter', letter: 'ư' })
    expect(session.game.pack.entries[5 + 4]).toBe('Ư')
    expect(run(session, { type: 'letter', letter: 'w' }).error).toContain('not a vi puzzle letter')
  })
})

describe('crossword board data', () => {
  test('numbers, highlights and tiles come from the pack state', () => {
    const session = start()
    const view = crosswordBoardView(session)
    expect(view.cornerLabels?.filter((label) => label !== '')).toEqual(['1', '2', '3', '4', '5'])
    expect(view.cornerLabels?.[0]).toBe('1')
    // Black cells keep the blocked fill; the entry and the cursor cell are tinted.
    expect(view.fills[1 * 5 + 1]).not.toBe(view.fills[0])
    expect(view.highlights?.[0]?.cells).toEqual([0, 1, 2, 3, 4])
    expect(view.highlights?.at(-1)?.cells).toEqual([0])
    const tiles = crosswordBoardTiles(type(session, 'c'))
    expect(tiles.letters[0]).toBe('C')
    expect(tiles.cursor).toEqual({ x: 1, y: 0 })
  })

  test('the same view object is returned while the highlighted state does not change', () => {
    const session = start()
    expect(crosswordBoardView(session)).toBe(crosswordBoardView(session))
    // Typing inside the same entry at the same cursor cell keeps the view (letters are tiles, not view).
    const typed = run(session, { type: 'letter', letter: 'c' }, { type: 'move', dx: -1, dy: 0 })
    expect(crosswordBoardView(typed)).toBe(crosswordBoardView(session))
    const other = run(session, { type: 'step-clue', delta: 1 })
    expect(crosswordBoardView(other)).not.toBe(crosswordBoardView(session))
  })

  test('revealed cells are tinted', () => {
    const view = crosswordBoardView(run(start(), { type: 'reveal', scope: 'cell' }))
    expect(view.highlights?.some((highlight) => highlight.cells.length === 1 && highlight.cells[0] === 0 && highlight.color === 0xc4b5fd)).toBe(true)
  })

  test('samples exist for the ids used here', () => {
    expect(getCrosswordSample('mini-en-1')).toBeDefined()
  })
})
