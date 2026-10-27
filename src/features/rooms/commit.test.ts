import { describe, expect, test } from 'bun:test'
import { createDefaultBoard, createGame, createSeededRandom, createStubDictionary, type GameState } from '@/core'
import { createSession, sessionReducer, type PlayAction, type PlaySession } from '@/features/play/session'
import { toCommit } from './commit'

const CENTER = 7

function session(rack: string[]): PlaySession {
  const game: GameState = createGame(
    { players: [{ name: 'A' }, { name: 'B' }], languages: ['en'], board: createDefaultBoard() },
    { dictionary: createStubDictionary(), random: createSeededRandom(3) },
  )
  return createSession({ ...game, racks: game.racks.map((existing, i) => (i === 0 ? rack : existing)) })
}
const run = (s: PlaySession, ...actions: PlayAction[]) => actions.reduce(sessionReducer, s)

describe('commit mapping', () => {
  test('play: staged tiles become a place message with the base version', () => {
    const staged = run(
      session(['C', 'A', 'T', 'E', 'R', 'S', 'N']),
      { type: 'toggle-tile', rackIndex: 0 },
      { type: 'toggle-tile', rackIndex: 1 },
      { type: 'tap-cell', x: CENTER, y: CENTER },
      { type: 'tap-cell', x: CENTER + 1, y: CENTER },
    )
    expect(toCommit(staged, 'play', 4)).toEqual({
      ok: true,
      message: {
        type: 'place',
        placements: [
          { x: CENTER, y: CENTER, letter: 'C' },
          { x: CENTER + 1, y: CENTER, letter: 'A' },
        ],
        base: 4,
      },
    })
  })

  test('play with nothing on the board is explained, not sent', () => {
    const result = toCommit(session(['C', 'A', 'T', 'E', 'R', 'S', 'N']), 'play', 0)
    expect(result).toEqual({ ok: false, error: 'Place at least one letter on the board first.' })
  })

  test('exchange sends the selected rack letters', () => {
    const staged = run(
      session(['C', 'A', 'T', 'E', 'R', 'S', 'N']),
      { type: 'toggle-tile', rackIndex: 2 },
      { type: 'toggle-tile', rackIndex: 0 },
    )
    expect(toCommit(staged, 'exchange', 9)).toEqual({
      ok: true,
      message: { type: 'exchange', letters: ['T', 'C'], base: 9 },
    })
  })

  test('exchange needs a selection and an empty board draft', () => {
    const base = session(['C', 'A', 'T', 'E', 'R', 'S', 'N'])
    expect(toCommit(base, 'exchange', 0).ok).toBe(false)
    const staged = run(
      base,
      { type: 'toggle-tile', rackIndex: 0 },
      { type: 'tap-cell', x: CENTER, y: CENTER },
    )
    const result = toCommit(staged, 'exchange', 0)
    expect(result).toEqual({ ok: false, error: 'Recall the letters on the board before exchanging.' })
  })

  test('pass', () => {
    expect(toCommit(session(['C']), 'pass', 2)).toEqual({ ok: true, message: { type: 'pass', base: 2 } })
  })
})
