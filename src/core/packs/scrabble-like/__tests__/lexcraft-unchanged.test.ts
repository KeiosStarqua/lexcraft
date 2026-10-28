import { describe, expect, test } from 'bun:test'
import {
  createBoard,
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  getRulePack,
  lexcraftPack,
  scrabbleLikePack,
  setCell,
  type LexcraftSession,
  type ScrabbleLikeSession,
} from '@/core'
import { blank, tile, withRack } from './helpers'

/** Same board and same move in both packs: Lexcraft stays count-based, only Word Rack uses values. */
describe('Lexcraft is unchanged by the scrabble-like pack', () => {
  let board = setCell(createBoard(9, 9), 4, 4, 'start')
  board = setCell(board, 3, 4, 'letter-2')
  board = setCell(board, 6, 4, 'word-2')
  const players = [{ name: 'A' }, { name: 'B' }]
  const env = () => ({ dictionary: createStubDictionary(), cellTypes: createDefaultCellTypeRegistry(), random: createSeededRandom(9) })
  const placements = [
    { x: 3, y: 4, letter: 'Q' },
    { x: 4, y: 4, letter: 'U' },
    { x: 5, y: 4, letter: 'A' },
    { x: 6, y: 4, letter: 'Z' },
  ]

  test('Lexcraft: (length 4 + 1 for the letter-2 tile) × 2 = 10, whatever the letters are worth', () => {
    const s = lexcraftPack.createState({ pack: 'lexcraft', players, languages: ['en'], board, config: {} }, env())
    const rigged: LexcraftSession = { ...s, pack: { ...s.pack, racks: [['Q', 'U', 'A', 'Z', 'E', 'E', 'E'], s.pack.racks[1] ?? []] } }
    const result = lexcraftPack.applyMove(rigged, { kind: 'place', placements })
    expect(result.ok && result.score).toBe(10)
    expect(lexcraftPack.scoreMove(rigged, { kind: 'place', placements })?.bonuses).toEqual([])
  })

  test('Word Rack: tile values drive the score for the same board and move', () => {
    const s = scrabbleLikePack.createState({ pack: 'scrabble-like', players, languages: ['en'], board, config: {} }, env())
    const rigged: ScrabbleLikeSession = withRack(s, [tile('Q', 10), tile('U', 1), tile('A', 1), tile('Z', 10)])
    const result = scrabbleLikePack.applyMove(rigged, { kind: 'place', placements })
    expect(result.ok && result.score).toBe((10 * 2 + 1 + 1 + 10) * 2) // 84
    expect(result.ok && result.score).not.toBe(10)
  })

  test('Lexcraft keeps its capabilities and never grows values, blanks or bonuses', () => {
    const { features, label } = getRulePack('lexcraft').capabilities
    expect(label).toBe('Lexcraft')
    expect(features.letterValues).toBe(false)
    expect(features.blanks).toBe(false)
    const s = lexcraftPack.createState({ pack: 'lexcraft', players, languages: ['en'], board, config: {} }, env())
    const json = JSON.stringify(lexcraftPack.serialize(s))
    expect(json).not.toContain('"blank"')
    expect(json).not.toContain('"value"')
    expect(lexcraftPack.parseConfig({ fullRackBonus: 50 }).ok).toBe(false)
  })

  test('the UI label is neutral', () => {
    expect(scrabbleLikePack.capabilities.label).toBe('Word Rack')
    expect(JSON.stringify(scrabbleLikePack.capabilities).toLowerCase()).not.toContain('scrabble')
    expect(blank().blank).toBe(true)
  })
})
