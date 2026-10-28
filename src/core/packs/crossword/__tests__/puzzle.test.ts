import { describe, expect, test } from 'bun:test'
import {
  CROSSWORD_SAMPLES,
  VI_FREQUENCIES,
  crosswordAlphabet,
  crosswordBoardProblems,
  crosswordPuzzleBoard,
  crosswordPuzzleProblems,
  deriveCrosswordGrid,
  getCrosswordSample,
  parseCrosswordPuzzle,
  setCell,
  type CrosswordPuzzle,
} from '@/core'
import { readWordListFile } from '../../../__tests__/helpers'

const en = getCrosswordSample('mini-en-1')!.puzzle
const vi = getCrosswordSample('mini-vi-1')!.puzzle

const withPuzzle = (patch: Partial<CrosswordPuzzle>): CrosswordPuzzle => ({ ...en, ...patch })
const errorOf = (input: unknown, size?: { width: number; height: number }) => {
  const result = parseCrosswordPuzzle(input, size)
  if (result.ok) throw new Error('expected the puzzle to be rejected')
  return result.error
}

describe('crossword samples', () => {
  test('every built-in sample is a valid puzzle', () => {
    expect(CROSSWORD_SAMPLES.length).toBeGreaterThanOrEqual(2)
    for (const sample of CROSSWORD_SAMPLES) {
      expect(crosswordPuzzleProblems(sample.puzzle)).toEqual([])
      expect(parseCrosswordPuzzle(sample.puzzle).ok).toBe(true)
    }
  })

  test('the vi sample answers are toneless syllables of the committed vi list', async () => {
    const words = new Set((await readWordListFile('vi')).split('\n').map((line) => line.trim().normalize('NFC').toUpperCase()))
    for (const answer of ['THANH', 'TRANG', 'HƯƠNG', 'GƯƠNG']) expect(words.has(answer)).toBe(true)
  })

  test('the en sample answers are in the committed en list', async () => {
    const words = new Set((await readWordListFile('en')).split('\n').map((line) => line.trim().toUpperCase()))
    for (const answer of ['CRANE', 'ALONG', 'STEER', 'CLAMS', 'ABODE', 'EAGER']) expect(words.has(answer)).toBe(true)
  })

  test('the vi alphabet is the 29 vi tile letters', () => {
    expect([...crosswordAlphabet('vi')!].sort()).toEqual(Object.keys(VI_FREQUENCIES).sort())
    expect(crosswordAlphabet('en')).toHaveLength(26)
    expect(crosswordAlphabet('fr')).toBeUndefined()
  })
})

describe('puzzle validation', () => {
  test('a solution of the wrong length is rejected with both counts', () => {
    expect(errorOf(withPuzzle({ solution: 'CRANE' }))).toContain('Solution has 5 characters')
    expect(errorOf(withPuzzle({ solution: 'CRANE' }))).toContain('needs 25')
  })

  test('a letter outside the alphabet is rejected', () => {
    const error = errorOf(withPuzzle({ solution: en.solution.replace('CRANE', 'CR4NE') }))
    expect(error).toContain('"4"')
    expect(error).toContain('alphabet')
    // Tone marks are not puzzle letters either.
    expect(errorOf(withPuzzle({ solution: en.solution.replace('CRANE', 'CRÀNE') }))).toContain('alphabet')
  })

  test('a clue for a missing entry is reported, an extra clue too', () => {
    const missing = { ...en.clues, across: { '1': en.clues.across['1']!, '4': en.clues.across['4']! } }
    expect(errorOf(withPuzzle({ clues: missing }))).toContain('Missing clue for 5 across')
    const extra = { ...en.clues, down: { ...en.clues.down, '9': 'No such entry' } }
    expect(errorOf(withPuzzle({ clues: extra }))).toContain('Clue "9 down" does not match')
    const blank = { ...en.clues, across: { ...en.clues.across, '1': '   ' } }
    expect(errorOf(withPuzzle({ clues: blank }))).toContain('Missing clue for 1 across')
  })

  test('a white cell in no word is rejected', () => {
    const solution = 'AB.CD' + 'E.F.G' + 'HI.JK' + 'LMNOP' + 'QRSTU'
    const error = errorOf({ ...en, solution, clues: { across: {}, down: {} } })
    expect(error).toContain('The white cell at row 2, column 3 is not part of any word')
  })

  test('an unsupported language and a bad size are rejected', () => {
    expect(errorOf(withPuzzle({ language: 'fr' }))).toContain('not supported')
    expect(errorOf(withPuzzle({ width: 3, height: 3, solution: 'ABCDEFGHI' }))).toContain('5 to 25')
  })

  test('malformed input never throws', () => {
    expect(errorOf('{not json')).toContain('not valid JSON')
    expect(errorOf(null)).toContain('JSON object')
    expect(errorOf({ title: 'x' })).toContain('language')
    expect(errorOf({ ...en, clues: undefined })).toContain('clues')
    expect(errorOf({ ...en, width: undefined, height: undefined })).toContain('width')
  })

  test('size can come from the board, and must agree with the puzzle', () => {
    const { width: _w, height: _h, ...bare } = en
    expect(parseCrosswordPuzzle(bare, { width: 5, height: 5 }).ok).toBe(true)
    expect(errorOf(en, { width: 6, height: 5 })).toContain('5×5 but the board is 6×5')
  })

  test('the solution is normalized to uppercase NFC', () => {
    const result = parseCrosswordPuzzle({ ...vi, solution: vi.solution.toLowerCase() })
    expect(result.ok && result.value.solution).toBe(vi.solution)
  })

  test('a board must match the black cells of the solution exactly', () => {
    const board = crosswordPuzzleBoard(en)
    expect(crosswordBoardProblems(en, board)).toEqual([])
    expect(crosswordBoardProblems(en, setCell(board, 0, 0, 'blocked'))[0]).toContain('row 1, column 1')
    expect(crosswordBoardProblems(en, setCell(board, 1, 1, 'plain'))[0]).toContain('black cell at row 2, column 2')
    expect(crosswordBoardProblems(en, { ...board, width: 6 })[0]).toContain('Board is 6×5')
  })
})

describe('numbering', () => {
  const grid = (rows: string[]) => {
    const width = rows[0]!.length
    return deriveCrosswordGrid(width, rows.length, [...rows.join('')].map((c) => c === '#'))
  }
  const summary = (g: ReturnType<typeof grid>) => g.slots.map((s) => `${s.number}${s.dir === 'across' ? 'A' : 'D'}:${s.length}`)

  test('the en sample numbers across and down as in a newspaper grid', () => {
    const g = deriveCrosswordGrid(5, 5, [...en.solution].map((c) => c === '.'))
    expect(summary(g)).toEqual(['1A:5', '4A:5', '5A:5', '1D:5', '2D:5', '3D:5'])
    expect(g.numbers.filter((n) => n !== null)).toEqual([1, 2, 3, 4, 5])
    // Cell (0,0) starts both an across and a down entry and carries one number.
    expect(g.numbers[0]).toBe(1)
    expect(g.acrossAt[0]).toBe(0)
    expect(g.downAt[0]).toBe(3)
  })

  test('single white cells between blacks get no number and no entry', () => {
    const g = grid([
      '..#..',
      '.#.#.',
      '..#..',
      '#...#',
      '.....',
    ])
    // Row 1: cells (2,1) is a 1-letter run both ways -> never numbered.
    expect(g.numbers[1 * 5 + 2]).toBeNull()
    expect(g.acrossAt[1 * 5 + 2]).toBeNull()
    expect(g.downAt[1 * 5 + 2]).toBeNull()
    expect(g.numbers.slice(0, 5)).toEqual([1, null, null, 2, 3])
    // (4,0) ends the across word 2 but starts its own down word; (1,0) is inside the across word only.
    expect(g.slots.filter((slot) => slot.number === 3).map((slot) => slot.dir)).toEqual(['down'])
    expect(g.acrossAt[4]).toBe(g.acrossAt[3])
    expect(g.numbers[1]).toBeNull()
  })

  test('numbers run row-major and entries need two letters', () => {
    const g = grid([
      '...#.',
      '.#.#.',
      '.....',
      '.#.#.',
      '.....',
    ])
    const numbered = g.slots.map((s) => [s.number, s.dir, s.x, s.y, s.length])
    expect(numbered).toEqual([
      [1, 'across', 0, 0, 3],
      [4, 'across', 0, 2, 5],
      [5, 'across', 0, 4, 5],
      [1, 'down', 0, 0, 5],
      [2, 'down', 2, 0, 5],
      [3, 'down', 4, 0, 5],
    ])
  })
})
