import {
  createDefaultBoard,
  createGame,
  createSeededRandom,
  createStubDictionary,
  setCell,
  type Board,
  type Dictionary,
  type GameState,
  type WordListSource,
} from '@/core'

export function newGame(
  options: { players?: number; languages?: string[]; board?: Board; dictionary?: Dictionary } = {},
): GameState {
  const count = options.players ?? 2
  return createGame(
    {
      players: Array.from({ length: count }, (_, i) => ({ name: `P${i + 1}` })),
      languages: options.languages ?? ['en'],
      board: options.board ?? createDefaultBoard(),
    },
    { dictionary: options.dictionary ?? createStubDictionary(), random: createSeededRandom(42) },
  )
}

/** Replaces the current player's rack. */
export function withRack(state: GameState, rack: string[], player = state.currentPlayerIndex): GameState {
  return { ...state, racks: state.racks.map((r, i) => (i === player ? rack : r)) }
}

/** Puts letters on the board: `[x, y, letter]`. */
export function withLetters(state: GameState, tiles: [number, number, string][]): GameState {
  const letters = state.letters.slice()
  for (const [x, y, letter] of tiles) letters[y * state.board.width + x] = letter
  return { ...state, letters }
}

export function withCells(board: Board, cells: [number, number, string][]): Board {
  return cells.reduce((b, [x, y, id]) => setCell(b, x, y, id), board)
}

/** Horizontal placements starting at (x, y). */
export function across(x: number, y: number, word: string) {
  return [...word].map((letter, i) => ({ x: x + i, y, letter }))
}

export function down(x: number, y: number, word: string) {
  return [...word].map((letter, i) => ({ x, y: y + i, letter }))
}

/** Reads the committed word lists of public/dictionaries (the same files the app serves). */
export const readWordListFile: WordListSource = (language) =>
  Bun.file(new URL(`../../../public/dictionaries/${language}.txt`, import.meta.url)).text()
