import { describe, expect, test } from 'bun:test'
import {
  createDefaultBoard,
  createGame,
  createSeededRandom,
  createStubDictionary,
  setCell,
  type GameState,
} from '@/core'
import {
  createSession,
  rackTiles,
  sessionReducer,
  shuffledOrder,
  toPlacements,
  type PlayAction,
  type PlaySession,
} from './session'

const CENTER = 7

function start(players = 2, tweak?: (game: GameState) => GameState): PlaySession {
  const game = createGame(
    {
      players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}` })),
      languages: ['en'],
      board: createDefaultBoard(),
    },
    { dictionary: createStubDictionary(), random: createSeededRandom(7) },
  )
  return createSession(tweak ? tweak(game) : game)
}

const run = (session: PlaySession, ...actions: PlayAction[]) => actions.reduce(sessionReducer, session)

/** Fixes P1's rack so tests do not depend on the shuffled bag. */
const withRack = (rack: string[]) => (game: GameState): GameState => ({
  ...game,
  racks: game.racks.map((existing, i) => (i === game.currentPlayerIndex ? rack : existing)),
})

describe('staging tiles', () => {
  test('selected letters are placed in selection order, one per tapped cell', () => {
    const session = run(
      start(2, withRack(['C', 'A', 'T', 'E', 'R', 'S', 'N'])),
      { type: 'toggle-tile', rackIndex: 0 },
      { type: 'toggle-tile', rackIndex: 1 },
      { type: 'tap-cell', x: CENTER, y: CENTER },
      { type: 'tap-cell', x: CENTER + 1, y: CENTER },
    )
    expect(toPlacements(session.draft)).toEqual([
      { x: CENTER, y: CENTER, letter: 'C' },
      { x: CENTER + 1, y: CENTER, letter: 'A' },
    ])
    expect(rackTiles(session).map((tile) => tile.state)).toEqual([
      'placed', 'placed', 'free', 'free', 'free', 'free', 'free',
    ])
  })

  test('tapping a pending cell returns its letter to the rack', () => {
    const session = run(
      start(),
      { type: 'toggle-tile', rackIndex: 2 },
      { type: 'tap-cell', x: CENTER, y: CENTER },
      { type: 'tap-cell', x: CENTER, y: CENTER },
    )
    expect(session.draft.pending).toEqual([])
    expect(rackTiles(session)[2]?.state).toBe('free')
  })

  test('toggling selects and deselects; a placed tile cannot be toggled', () => {
    let session = run(start(), { type: 'toggle-tile', rackIndex: 0 })
    expect(rackTiles(session)[0]).toMatchObject({ state: 'selected', order: 1 })
    session = run(session, { type: 'toggle-tile', rackIndex: 0 })
    expect(rackTiles(session)[0]?.state).toBe('free')
    session = run(session, { type: 'toggle-tile', rackIndex: 0 }, { type: 'tap-cell', x: CENTER, y: CENTER })
    expect(run(session, { type: 'toggle-tile', rackIndex: 0 })).toBe(session)
  })

  test('tapping a cell with no selected letter explains what to do', () => {
    const session = run(start(), { type: 'tap-cell', x: CENTER, y: CENTER })
    expect(session.error).toBe('Select a letter from your rack first.')
  })

  test('blocked cells refuse letters; recall clears the draft', () => {
    const blocked = start(2, (game) => ({
      ...game,
      board: setCell(game.board, 0, 0, 'blocked'),
    }))
    let session = run(blocked, { type: 'toggle-tile', rackIndex: 0 }, { type: 'tap-cell', x: 0, y: 0 })
    expect(session.error).toBe('That cell is blocked.')
    session = run(session, { type: 'tap-cell', x: 1, y: 1 }, { type: 'recall' })
    expect(session.draft).toEqual({ selected: [], pending: [] })
    expect(session.error).toBeNull()
  })

  test('a committed cell is reusable only with the same letter and spends no rack tile', () => {
    const base = start(1, (game) => {
      const letters = game.letters.slice()
      letters[CENTER * game.board.width + CENTER] = 'A'
      return withRack(['A', 'B', 'T', 'E', 'R', 'S', 'N'])({ ...game, letters })
    })
    const wrong = run(base, { type: 'toggle-tile', rackIndex: 1 }, { type: 'tap-cell', x: CENTER, y: CENTER })
    expect(wrong.error).toBe('That cell already holds A.')
    const reused = run(base, { type: 'toggle-tile', rackIndex: 0 }, { type: 'tap-cell', x: CENTER, y: CENTER })
    expect(reused.draft.pending).toEqual([{ x: CENTER, y: CENTER, letter: 'A', rackIndex: null }])
    expect(rackTiles(reused)[0]?.state).toBe('selected')
  })
})

describe('turn actions', () => {
  const stage = (session: PlaySession, slots: number[], at: [number, number][]) =>
    run(
      session,
      ...slots.map((rackIndex): PlayAction => ({ type: 'toggle-tile', rackIndex })),
      ...at.map(([x, y]): PlayAction => ({ type: 'tap-cell', x, y })),
    )

  test('play commits, scores, refills the rack and hands the device over', () => {
    const staged = stage(start(2, withRack(['C', 'A', 'T', 'E', 'R', 'S', 'N'])), [0, 1, 2], [
      [CENTER, CENTER],
      [CENTER + 1, CENTER],
      [CENTER + 2, CENTER],
    ])
    const session = run(staged, { type: 'play' })
    expect(session.error).toBeNull()
    expect(session.game.letters[CENTER * 15 + CENTER]).toBe('C')
    expect(session.game.players[0]?.score).toBe(3)
    expect(session.game.currentPlayerIndex).toBe(1)
    expect(session.game.racks[0]?.length).toBe(7)
    expect(session.draft).toEqual({ selected: [], pending: [] })
    expect(session.lastMove).toBe('P1 played CAT for 3 points.')
    expect(session.handoff).toBe(true)
    // Nothing can be staged until the next player continues.
    expect(run(session, { type: 'toggle-tile', rackIndex: 0 })).toBe(session)
    expect(run(session, { type: 'continue' }).handoff).toBe(false)
  })

  test('an illegal play keeps the draft and reports why', () => {
    const staged = stage(start(2, withRack(['C', 'A', 'T', 'E', 'R', 'S', 'N'])), [0, 1], [
      [0, 0],
      [1, 0],
    ])
    const session = run(staged, { type: 'play' })
    expect(session.error).toBe('The first play must cover a start cell')
    expect(session.draft.pending.length).toBe(2)
    expect(session.game).toBe(staged.game)
  })

  test('play with nothing staged asks for a letter', () => {
    expect(run(start(), { type: 'play' }).error).toBe('Place at least one letter on the board first.')
  })

  test('exchange needs a selection and no staged tiles; success ends the turn', () => {
    const rack = ['C', 'A', 'T', 'E', 'R', 'S', 'N']
    expect(run(start(), { type: 'exchange' }).error).toBe('Select the rack letters you want to exchange.')

    const staged = stage(start(2, withRack(rack)), [0], [[CENTER, CENTER]])
    expect(run(staged, { type: 'toggle-tile', rackIndex: 1 }, { type: 'exchange' }).error).toBe(
      'Recall the letters on the board before exchanging.',
    )

    const session = run(
      start(2, withRack(rack)),
      { type: 'toggle-tile', rackIndex: 0 },
      { type: 'toggle-tile', rackIndex: 1 },
      { type: 'exchange' },
    )
    expect(session.error).toBeNull()
    expect(session.game.currentPlayerIndex).toBe(1)
    expect(session.game.racks[0]?.length).toBe(7)
    expect(session.lastMove).toBe('P1 exchanged 2 letters.')
  })

  test('passing clears the staged draft; a solo pass finishes the game and locks actions', () => {
    const solo = stage(start(1), [0], [[CENTER, CENTER]])
    const done = run(solo, { type: 'pass' })
    expect(done.game.status).toBe('finished')
    expect(done.draft).toEqual({ selected: [], pending: [] })
    expect(done.handoff).toBe(false)
    expect(run(done, { type: 'toggle-tile', rackIndex: 0 })).toBe(done)
    expect(run(done, { type: 'pass' })).toBe(done)
  })

  test('a full round of passes in pass-and-play ends the game', () => {
    const session = run(run(start(2), { type: 'pass' }, { type: 'continue' }), { type: 'pass' })
    expect(session.game.status).toBe('finished')
    expect(session.game.winners).toEqual([0, 1])
  })
})

describe('shuffle', () => {
  test('changes display order only, and is a permutation', () => {
    const order = shuffledOrder(7, createSeededRandom(3))
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
    const before = start()
    const session = run(before, { type: 'shuffle', order })
    expect(rackTiles(session).map((tile) => tile.rackIndex)).toEqual(order)
    expect(session.game).toBe(before.game)
  })
})
