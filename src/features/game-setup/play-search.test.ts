import { describe, expect, test } from 'bun:test'
import { createDefaultBoard, encodeBoardShare } from '@/core'
import { buildPlaySearch } from './play-search'
import { defaultSetupValues, type SetupValues } from './setup-schema'

const names = (values: SetupValues, list: string[]): SetupValues => ({
  ...values,
  playerNames: [...list, ...Array(4 - list.length).fill('')],
})

describe('buildPlaySearch', () => {
  test('lexcraft plain board matches the pre-modes link exactly (no mode param)', () => {
    const values = { ...defaultSetupValues('lexcraft'), playerCount: 2, languages: ['en', 'vi'], width: 9, height: 11 }
    expect(buildPlaySearch(names(values, ['Ann', '  ']), null)).toEqual({
      names: ['Ann', 'Player 2'],
      languages: ['en', 'vi'],
      width: 9,
      height: 11,
    })
  })

  test('lexcraft with the editor board sends the payload and its size, as before', () => {
    const board = createDefaultBoard(7, 9)
    const payload = encodeBoardShare(board)
    expect(buildPlaySearch(defaultSetupValues('lexcraft'), { payload, width: 7, height: 9 })).toEqual({
      names: ['Player 1'],
      languages: ['en'],
      width: 7,
      height: 9,
      board: payload,
    })
  })

  test('scrabble-like sends its mode and languages; a plain board sends the size', () => {
    const search = buildPlaySearch({ ...defaultSetupValues('scrabble-like'), presetId: null, playerCount: 2, languages: ['vi'] }, null)
    expect(search).toMatchObject({ mode: 'scrabble-like', languages: ['vi'], names: ['Player 1', 'Player 2'] })
    expect(search.puzzle).toBeUndefined()
    expect(search).toMatchObject({ width: 15, height: 15 })
  })

  test('a preset sends its id and no size or board; the editor board wins over a preset', () => {
    const preset = { ...defaultSetupValues('scrabble-like'), presetId: 'premium' }
    const search = buildPlaySearch(preset, null)
    expect(search).toMatchObject({ mode: 'scrabble-like', puzzle: 'premium' })
    expect(search.width).toBeUndefined()
    expect(search.board).toBeUndefined()
    const payload = encodeBoardShare(createDefaultBoard(5, 5))
    const custom = buildPlaySearch(preset, { payload, width: 5, height: 5 })
    expect(custom).toMatchObject({ board: payload, width: 5, height: 5 })
    expect(custom.puzzle).toBeUndefined()
  })

  test('crossword (preset-only, puzzle-defined language) sends the puzzle only, never a board or languages', () => {
    const payload = encodeBoardShare(createDefaultBoard(5, 5))
    const search = buildPlaySearch(
      { ...defaultSetupValues('crossword'), presetId: 'mini-1', playerCount: 1 },
      { payload, width: 5, height: 5 },
    )
    expect(search).toEqual({ mode: 'crossword', names: ['Player 1'], puzzle: 'mini-1' })
  })

  test('only the first playerCount names are used', () => {
    const values = { ...defaultSetupValues('lexcraft'), playerCount: 2 }
    expect(buildPlaySearch(names(values, ['A', 'B', 'C']), null).names).toEqual(['A', 'B'])
  })
})
