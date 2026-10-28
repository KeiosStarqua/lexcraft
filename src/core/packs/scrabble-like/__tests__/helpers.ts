import {
  createBoard,
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  scrabbleLikePack,
  setCell,
  START_CELL_ID,
  type Board,
  type Dictionary,
  type ScrabbleLikeConfig,
  type ScrabbleLikeSession,
  type Tile,
} from '@/core'

/** A 9×9 board (so the 15×15 premium preset is not swapped in): plain, start at (4, 4). */
export function plain9(cells: [number, number, string][] = []): Board {
  let board = setCell(createBoard(9, 9), 4, 4, START_CELL_ID)
  for (const [x, y, id] of cells) board = setCell(board, x, y, id)
  return board
}

export function newSession(
  options: {
    players?: number
    languages?: string[]
    board?: Board
    config?: Partial<ScrabbleLikeConfig>
    dictionary?: Dictionary
    seed?: number
  } = {},
): ScrabbleLikeSession {
  const count = options.players ?? 2
  return scrabbleLikePack.createState(
    {
      pack: 'scrabble-like',
      players: Array.from({ length: count }, (_, i) => ({ name: `P${i + 1}` })),
      languages: options.languages ?? ['en'],
      board: options.board ?? plain9(),
      config: options.config ?? {},
    },
    {
      dictionary: options.dictionary ?? createStubDictionary(),
      cellTypes: createDefaultCellTypeRegistry(),
      random: createSeededRandom(options.seed ?? 7),
    },
  )
}

export const tile = (letter: string, value = 1): Tile => ({ letter, value })
export const blank = (): Tile => ({ letter: '', blank: true, value: 0 })

/** Replaces one player's rack. */
export function withRack(s: ScrabbleLikeSession, rack: Tile[], player = s.currentPlayerIndex): ScrabbleLikeSession {
  return { ...s, pack: { ...s.pack, racks: s.pack.racks.map((r, i) => (i === player ? rack : r)) } }
}

export function withBag(s: ScrabbleLikeSession, bag: Tile[]): ScrabbleLikeSession {
  return { ...s, pack: { ...s.pack, bag } }
}

/** Puts tiles on the board: `[x, y, tile]`. */
export function withTiles(s: ScrabbleLikeSession, tiles: [number, number, Tile][]): ScrabbleLikeSession {
  const letters = s.pack.letters.slice()
  for (const [x, y, t] of tiles) letters[y * s.setup.board.width + x] = t
  return { ...s, pack: { ...s.pack, letters } }
}

export function across(x: number, y: number, word: string, blanks: number[] = []) {
  return [...word].map((letter, i) => ({ x: x + i, y, letter, ...(blanks.includes(i) ? { blank: true } : {}) }))
}

export function down(x: number, y: number, word: string) {
  return [...word].map((letter, i) => ({ x, y: y + i, letter }))
}

/** A dictionary of exactly these words. */
export function dictionaryOf(...words: string[]): Dictionary {
  const set = new Set(words)
  return { has: (word) => set.has(word) }
}
