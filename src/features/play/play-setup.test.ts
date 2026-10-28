import { describe, expect, test } from 'bun:test'
import { createDefaultBoard, createDefaultCellTypeRegistry, createSeededRandom, createStubDictionary, encodeBoardShare, setCell } from '@/core'
import { InvalidBoardError } from './play-board'
import { assertPlayable, PackSetupError, resolvePlaySetup } from './play-setup'
import { playSearchSchema, type PlaySearch } from './search-schema'
import { packUi } from './packs/lexcraft'
import { loadPackUi } from './pack-ui-registry'

const parse = (input: Record<string, unknown> = {}): PlaySearch => playSearchSchema.parse(input)

describe('/play search params', () => {
  test('mode defaults to lexcraft, so every old link keeps its meaning', () => {
    const search = parse()
    expect(search.mode).toBe('lexcraft')
    expect(search).toMatchObject({ names: ['Player 1'], languages: ['en'], width: 15, height: 15 })
    expect(search.puzzle).toBeUndefined()
  })

  test('accepts the three modes and a puzzle id; rejects an unknown mode', () => {
    expect(parse({ mode: 'crossword', puzzle: 'mini-1' })).toMatchObject({ mode: 'crossword', puzzle: 'mini-1' })
    expect(parse({ mode: 'scrabble-like' }).mode).toBe('scrabble-like')
    expect(playSearchSchema.safeParse({ mode: 'chess' }).success).toBe(false)
  })
})

describe('resolvePlaySetup', () => {
  test('without board= it plays the default Lexcraft board', () => {
    const resolved = resolvePlaySetup(parse({ width: 9, height: 7 }))
    expect(resolved.pack.id).toBe('lexcraft')
    expect(resolved.board).toEqual(createDefaultBoard(9, 7))
    expect(resolved.setup).toMatchObject({ pack: 'lexcraft', players: [{ name: 'Player 1' }], languages: ['en'], config: {} })
    expect(resolved.needs).toEqual({ mode: 'validate-words', languages: ['en'] })
    expect(() => assertPlayable(resolved)).not.toThrow()
  })

  test('with a v1 board= payload it plays that board, in any mode', () => {
    const board = setCell(createDefaultBoard(9, 9), 0, 0, 'word-3')
    const payload = encodeBoardShare(board)
    expect(resolvePlaySetup(parse({ board: payload })).board).toEqual(board)
    expect(resolvePlaySetup(parse({ board: payload, mode: 'scrabble-like' })).board).toEqual(board)
  })

  test('keeps the old messages for a bad board and a board without a start cell', () => {
    expect(() => resolvePlaySetup(parse({ board: 'nope!' }))).toThrow(InvalidBoardError)
    const noStart = setCell(createDefaultBoard(9, 9), 4, 4, 'plain')
    expect(() => resolvePlaySetup(parse({ board: encodeBoardShare(noStart) }))).toThrow(
      'This board cannot be played: This board has no start cell, so it cannot be played',
    )
  })

  test('a board= payload made for another pack is refused', () => {
    const payload = encodeBoardShare(createDefaultBoard(9, 9), 'crossword')
    expect(() => resolvePlaySetup(parse({ board: payload }))).toThrow(/crossword/)
    expect(() => resolvePlaySetup(parse({ board: payload, mode: 'scrabble-like' }))).toThrow(/crossword/)
    expect(resolvePlaySetup(parse({ board: payload, mode: 'crossword' })).pack.id).toBe('crossword')
  })

  test('modes that are not implemented yet are refused with a plain message', () => {
    for (const mode of ['crossword', 'scrabble-like'] as const) {
      const resolved = resolvePlaySetup(parse({ mode }))
      expect(resolved.pack.id).toBe(mode)
      if (resolved.pack.version > 0) continue // implemented by its unit (stubs are version 0)
      expect(() => assertPlayable(resolved)).toThrow(PackSetupError)
      expect(() => assertPlayable(resolved)).toThrow(/not implemented/)
    }
  })

  test('a puzzle id travels in setup.data', () => {
    expect(resolvePlaySetup(parse({ mode: 'crossword', puzzle: 'mini-1' })).setup.data).toEqual({ puzzle: 'mini-1' })
  })
})

describe('pack UI registry and the Lexcraft UI', () => {
  const env = () => ({
    dictionary: createStubDictionary(),
    cellTypes: createDefaultCellTypeRegistry(),
    random: createSeededRandom(7),
  })

  test('all three ids resolve to a UI', async () => {
    for (const id of ['lexcraft', 'crossword', 'scrabble-like'] as const) {
      expect((await loadPackUi(id)).id).toBe(id)
    }
    expect(await loadPackUi('lexcraft')).toBe(packUi)
  })

  test('createSession deals the same racks as the engine and the board view is cached per board', () => {
    const setup = resolvePlaySetup(parse({ names: ['Ann', 'Bo'] })).setup
    const session = packUi.createSession(setup, env())
    expect(session.game.racks.map((rack) => rack.length)).toEqual([7, 7])
    expect(packUi.status(session)).toMatchObject({ placed: 0, error: null, lastMove: null, handoff: false, finished: false })
    expect(packUi.boardView(session)).toBe(packUi.boardView({ ...session, error: 'x' }))
    expect(packUi.onCellTap(session, 3, 4)).toEqual({ type: 'tap-cell', x: 3, y: 4 })
  })

  test('a seed in the setup makes the deal reproducible', () => {
    const setup = { ...resolvePlaySetup(parse()).setup, seed: 99 }
    expect(packUi.createSession(setup, env()).game.racks).toEqual(packUi.createSession(setup, env()).game.racks)
  })

  test('messages summarize events with player names', () => {
    const players = [{ name: 'Ann' }, { name: 'Bo' }]
    expect(
      packUi.messages([{ type: 'scored', player: 1, words: [{ text: 'CAT', score: 3 }], total: 3 }], players),
    ).toBe('Bo played CAT for 3 points.')
    expect(packUi.messages([{ type: 'exchanged', player: 0, count: 1 }], players)).toBe('Ann exchanged 1 letter.')
    expect(packUi.messages([{ type: 'passed', player: 0 }, { type: 'finished', winners: [0] }], players)).toBe('Ann passed.')
  })
})
