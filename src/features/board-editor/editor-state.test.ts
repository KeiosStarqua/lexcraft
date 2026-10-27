import { describe, expect, test } from 'bun:test'
import { countStartCells, createDefaultBoard, getCell, setCell } from '@/core'
import { createEditorState, editorReducer, HISTORY_LIMIT, type EditorAction } from './editor-state'

const run = (actions: EditorAction[], state = createEditorState(createDefaultBoard(9, 9))) =>
  actions.reduce(editorReducer, state)

describe('editorReducer', () => {
  test('paints a cell and ignores out-of-range taps', () => {
    const state = run([
      { type: 'paint', x: 1, y: 2, cell: 'word-3' },
      { type: 'paint', x: 99, y: 0, cell: 'blocked' },
    ])
    expect(getCell(state.board, 1, 2)).toBe('word-3')
    expect(state.past.length).toBe(1)
  })

  test('painting the same type again does not grow the history', () => {
    const once = run([{ type: 'paint', x: 0, y: 0, cell: 'blocked' }])
    const twice = editorReducer(once, { type: 'paint', x: 0, y: 0, cell: 'blocked' })
    expect(twice).toBe(once)
  })

  test('undo and redo walk the history; a new edit drops the redo branch', () => {
    const painted = run([
      { type: 'paint', x: 0, y: 0, cell: 'blocked' },
      { type: 'paint', x: 1, y: 0, cell: 'blocked' },
    ])
    const undone = run([{ type: 'undo' }], painted)
    expect(getCell(undone.board, 1, 0)).toBe('plain')
    expect(getCell(undone.board, 0, 0)).toBe('blocked')
    expect(run([{ type: 'redo' }], undone).board).toEqual(painted.board)
    const branched = run([{ type: 'paint', x: 2, y: 0, cell: 'word-2' }], undone)
    expect(branched.future.length).toBe(0)
    expect(run([{ type: 'undo' }], createEditorState()).past.length).toBe(0)
  })

  test('resize keeps painted cells; undo restores the old size', () => {
    const state = run([
      { type: 'paint', x: 0, y: 0, cell: 'letter-3' },
      { type: 'resize', width: 12, height: 6 },
    ])
    expect(state.board.width).toBe(12)
    expect(state.board.height).toBe(6)
    expect(getCell(state.board, 0, 0)).toBe('letter-3')
    expect(run([{ type: 'undo' }], state).board.width).toBe(9)
  })

  test('clear resets cells at the same size and is undoable', () => {
    const painted = run([{ type: 'paint', x: 0, y: 0, cell: 'blocked' }])
    const cleared = run([{ type: 'clear' }], painted)
    expect(cleared.board).toEqual(createDefaultBoard(9, 9))
    expect(run([{ type: 'undo' }], cleared).board).toEqual(painted.board)
  })

  test('add-start restores a centre start only when none exists', () => {
    const noStart = run([{ type: 'paint', x: 4, y: 4, cell: 'plain' }])
    expect(countStartCells(noStart.board)).toBe(0)
    const fixed = run([{ type: 'add-start' }], noStart)
    expect(getCell(fixed.board, 4, 4)).toBe('start')
    expect(editorReducer(fixed, { type: 'add-start' })).toBe(fixed)
  })

  test('load replaces the board', () => {
    const loaded = setCell(createDefaultBoard(5, 5), 0, 0, 'word-3')
    const state = run([{ type: 'load', board: loaded }])
    expect(state.board).toBe(loaded)
    expect(state.past.length).toBe(1)
  })

  test('history is capped', () => {
    let state = createEditorState()
    for (let i = 0; i < HISTORY_LIMIT + 20; i += 1) {
      state = editorReducer(state, { type: 'paint', x: i % 15, y: Math.floor(i / 15) % 15, cell: i % 2 === 0 ? 'blocked' : 'word-2' })
    }
    expect(state.past.length).toBe(HISTORY_LIMIT)
  })
})
