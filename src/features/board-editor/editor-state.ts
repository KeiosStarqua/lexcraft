import {
  clearBoard,
  createDefaultBoard,
  ensureStartCell,
  resizeBoard,
  setCell,
  type Board,
  type CellTypeId,
} from '@/core'

/** The board being edited plus an undo/redo history of earlier boards. */
export interface EditorState {
  readonly board: Board
  readonly past: readonly Board[]
  readonly future: readonly Board[]
}

export type EditorAction =
  | { type: 'paint'; x: number; y: number; cell: CellTypeId }
  | { type: 'resize'; width: number; height: number }
  /** All plain with a centre start, same size. */
  | { type: 'clear' }
  /** Replaces the board (opened file or link). */
  | { type: 'load'; board: Board }
  /** Sets the centre cell to `start` when the board has none. */
  | { type: 'add-start' }
  | { type: 'undo' }
  | { type: 'redo' }

export const HISTORY_LIMIT = 100

export function createEditorState(board: Board = createDefaultBoard()): EditorState {
  return { board, past: [], future: [] }
}

export function sameBoard(a: Board, b: Board): boolean {
  return a.width === b.width && a.height === b.height && a.cells.every((id, i) => id === b.cells[i])
}

/** Makes `board` current and remembers the old one; a no-change edit leaves the state (and history) alone. */
function commit(state: EditorState, board: Board): EditorState {
  if (sameBoard(state.board, board)) return state
  return { board, past: [...state.past, state.board].slice(-HISTORY_LIMIT), future: [] }
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'paint': {
      const { board } = state
      if (action.x < 0 || action.y < 0 || action.x >= board.width || action.y >= board.height) return state
      return commit(state, setCell(board, action.x, action.y, action.cell))
    }
    case 'resize':
      return commit(state, resizeBoard(state.board, action.width, action.height))
    case 'clear':
      return commit(state, clearBoard(state.board))
    case 'load':
      return commit(state, action.board)
    case 'add-start':
      return commit(state, ensureStartCell(state.board))
    case 'undo': {
      const previous = state.past.at(-1)
      if (!previous) return state
      return { board: previous, past: state.past.slice(0, -1), future: [state.board, ...state.future] }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next) return state
      return { board: next, past: [...state.past, state.board], future: rest }
    }
  }
}
