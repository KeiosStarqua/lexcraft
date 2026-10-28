import { describe, expect, test } from 'bun:test'
import {
  createBoard,
  createDefaultCellTypeRegistry,
  createSeededRandom,
  createStubDictionary,
  scrabbleLikePack,
  setCell,
  type Tile,
} from '@/core'
import {
  createSession,
  previewScore,
  rackTiles,
  wordRackMessages,
  wordRackReducer,
  type WordRackAction,
  type WordRackSession,
} from './session'

const tile = (letter: string, value = 1): Tile => ({ letter, value })
const blank = (): Tile => ({ letter: '', blank: true, value: 0 })

function start(rack: Tile[], options: { players?: number; premium?: [number, number, string][]; bag?: Tile[] } = {}): WordRackSession {
  let board = setCell(createBoard(9, 9), 4, 4, 'start')
  for (const [x, y, id] of options.premium ?? []) board = setCell(board, x, y, id)
  const count = options.players ?? 2
  const game = scrabbleLikePack.createState(
    {
      pack: 'scrabble-like',
      players: Array.from({ length: count }, (_, i) => ({ name: `P${i + 1}` })),
      languages: ['en'],
      board,
      config: {},
    },
    { dictionary: createStubDictionary(), cellTypes: createDefaultCellTypeRegistry(), random: createSeededRandom(3) },
  )
  const rigged = {
    ...game,
    pack: {
      ...game.pack,
      racks: game.pack.racks.map((r, i) => (i === 0 ? rack : r)),
      bag: options.bag ?? game.pack.bag,
    },
  }
  return createSession(rigged)
}

const run = (session: WordRackSession, ...actions: WordRackAction[]) => actions.reduce(wordRackReducer, session)
const pick = (slot: number): WordRackAction => ({ type: 'toggle-tile', rackIndex: slot })
const tap = (x: number, y: number): WordRackAction => ({ type: 'tap-cell', x, y })

const CAT = () => [tile('C', 3), tile('A'), tile('T')]

describe('word rack session', () => {
  test('select, place, preview, play: score, next player, hand-off', () => {
    let s = start(CAT(), { premium: [[5, 4, 'letter-2']] })
    s = run(s, pick(0), pick(1), pick(2), tap(4, 4), tap(5, 4), tap(6, 4))
    expect(s.draft.pending.map((p) => [p.letter, p.value])).toEqual([['C', 3], ['A', 1], ['T', 1]])
    expect(rackTiles(s).map((t) => t.state)).toEqual(['placed', 'placed', 'placed', ...Array(Math.max(0, s.game.pack.racks[0]!.length - 3)).fill('free')])
    expect(previewScore(s)).toMatchObject({ total: 3 + 1 * 2 + 1, words: [{ text: 'CAT', score: 6 }] })
    s = run(s, { type: 'play' })
    expect(s.error).toBeNull()
    expect(s.game.players[0]?.score).toBe(6)
    expect(s.game.currentPlayerIndex).toBe(1)
    expect(s.handoff).toBe(true)
    expect(s.lastMove).toBe('P1 played CAT for 6 points.')
    expect(s.draft.pending).toEqual([])
    // the preview matches the committed score
    expect(s.game.players[0]?.score).toBe(previewScore({ ...start(CAT(), { premium: [[5, 4, 'letter-2']] }), draft: { selected: [], pending: [
      { x: 4, y: 4, letter: 'C', blank: false, value: 3, rackIndex: 0 },
      { x: 5, y: 4, letter: 'A', blank: false, value: 1, rackIndex: 1 },
      { x: 6, y: 4, letter: 'T', blank: false, value: 1, rackIndex: 2 },
    ] } })!.total)
  })

  test('input is blocked behind the hand-off screen until Continue', () => {
    let s = run(start(CAT()), pick(0), pick(1), pick(2), tap(3, 4), tap(4, 4), tap(5, 4), { type: 'play' })
    expect(s.handoff).toBe(true)
    expect(run(s, pick(0))).toBe(s)
    s = run(s, { type: 'continue' })
    expect(s.handoff).toBe(false)
    expect(run(s, pick(0)).draft.selected).toEqual([0])
  })

  test('solo play has no hand-off', () => {
    const s = run(start(CAT(), { players: 1 }), pick(0), pick(1), pick(2), tap(3, 4), tap(4, 4), tap(5, 4), { type: 'play' })
    expect(s.handoff).toBe(false)
  })

  test('tapping a staged tile recalls it; Recall clears everything', () => {
    let s = run(start(CAT()), pick(0), pick(1), tap(4, 4), tap(5, 4))
    s = run(s, tap(4, 4))
    expect(s.draft.pending).toHaveLength(1)
    s = run(s, { type: 'recall' })
    expect(s.draft).toEqual({ selected: [], pending: [] })
  })

  test('errors stay in the session and nothing changes: no selection, blocked, occupied cell, bad word', () => {
    expect(run(start(CAT()), tap(4, 4)).error).toBe('Select a tile from your rack first.')
    let s = start(CAT())
    s = { ...s, game: { ...s.game, pack: { ...s.game.pack, letters: s.game.pack.letters.map((l, i) => (i === 0 ? tile('Z', 10) : l)) } } }
    expect(run(s, pick(0), tap(0, 0)).error).toBe('That cell already holds Z.')
    const blocked = (() => {
      const base = start(CAT())
      const board = setCell(base.game.setup.board, 0, 0, 'blocked')
      return { ...base, game: { ...base.game, setup: { ...base.game.setup, board } } }
    })()
    expect(run(blocked, pick(0), tap(0, 0)).error).toBe('That cell is blocked.')
    const off = run(start(CAT()), pick(0), pick(1), tap(0, 0), tap(1, 0), { type: 'play' })
    expect(off.error).toBe('The first play must cover a start cell')
    expect(off.game.turn).toBe(0)
    expect(run(start(CAT()), { type: 'play' }).error).toBe('Place at least one tile on the board first.')
  })
})

describe('blank tiles', () => {
  test('a blank asks for a letter, scores 0 and is checked as that letter', () => {
    let s = start([tile('C', 3), blank(), tile('T')], { premium: [[5, 4, 'letter-3']] })
    s = run(s, pick(1), tap(5, 4))
    expect(s.blankPrompt).toEqual({ x: 5, y: 4, rackIndex: 1 })
    expect(s.draft.pending).toHaveLength(0)
    s = run(s, { type: 'assign-blank', letter: 'A' })
    expect(s.blankPrompt).toBeNull()
    expect(s.draft.pending).toEqual([{ x: 5, y: 4, letter: 'A', blank: true, value: 0, rackIndex: 1 }])
    s = run(s, pick(0), pick(2), tap(4, 4), tap(6, 4))
    expect(previewScore(s)?.total).toBe(3 + 0 + 1)
    s = run(s, { type: 'play' })
    expect(s.game.players[0]?.score).toBe(4)
    expect(s.game.pack.letters[4 * 9 + 5]).toEqual({ letter: 'A', blank: true, value: 0 })
  })

  test('the picker blocks other input; Cancel keeps the blank selected', () => {
    let s = run(start([blank(), tile('A')]), pick(0), tap(4, 4))
    expect(run(s, pick(1))).toBe(s)
    expect(run(s, { type: 'play' })).toBe(s)
    s = run(s, { type: 'cancel-blank' })
    expect(s.blankPrompt).toBeNull()
    expect(s.draft.selected).toEqual([0])
  })

  test('a letter outside the alphabet is refused', () => {
    const s = run(start([blank()]), pick(0), tap(4, 4), { type: 'assign-blank', letter: 'Đ' })
    expect(s.blankPrompt).not.toBeNull()
    expect(s.error).toBe('Pick one of the letters offered.')
  })

  test('the rack shows a blank as ?', () => {
    expect(rackTiles(start([blank(), tile('A')]))[0]).toMatchObject({ letter: '?', value: 0 })
  })
})

describe('full-rack bonus, exchange, pass', () => {
  const seven = () => ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter) => tile(letter))

  test('using all 7 tiles shows the bonus in the preview, the message and the toast', () => {
    let s = start(seven(), { players: 1 })
    s = run(s, ...[0, 1, 2, 3, 4, 5, 6].map(pick))
    for (let i = 0; i < 7; i += 1) s = run(s, tap(1 + i, 4))
    expect(previewScore(s)).toMatchObject({ total: 57, bonuses: [{ label: 'Full rack', points: 50 }] })
    s = run(s, { type: 'play' })
    expect(s.game.players[0]?.score).toBe(57)
    expect(s.toast).toBe('Full rack bonus! +50')
    expect(s.lastMove).toBe('P1 played ABCDEFG for 57 points including a 50-point full rack bonus.')
    expect(run(s, pick(0)).toast).toBeNull()
  })

  test('exchange is blocked with a small bag and works with a big one', () => {
    const small = run(start(CAT(), { bag: Array.from({ length: 6 }, () => tile('E')) }), pick(0), { type: 'exchange' })
    expect(small.error).toBe('Exchange needs at least 7 tiles in the bag')
    expect(small.game.turn).toBe(0)
    const big = run(start(CAT(), { bag: Array.from({ length: 20 }, () => tile('E')) }), pick(0), { type: 'exchange' })
    expect(big.error).toBeNull()
    expect(big.lastMove).toBe('P1 exchanged 1 tile.')
    expect(big.game.currentPlayerIndex).toBe(1)
  })

  test('exchange needs a selection and no staged tiles', () => {
    expect(run(start(CAT()), { type: 'exchange' }).error).toBe('Select the rack tiles you want to exchange.')
    expect(run(start(CAT()), pick(0), tap(4, 4), pick(1), { type: 'exchange' }).error).toBe(
      'Recall the tiles on the board before exchanging.',
    )
  })

  test('passing out ends the game with the end report', () => {
    let s = run(start(CAT()), { type: 'pass' }, { type: 'continue' })
    expect(s.lastMove).toBe('P1 passed.')
    s = run(s, { type: 'pass' })
    expect(s.game.status).toBe('finished')
    expect(s.game.pack.endReport?.reason).toBe('passes')
    expect(s.handoff).toBe(false)
    expect(run(s, pick(0))).toBe(s)
  })
})

describe('messages', () => {
  test('summaries', () => {
    const players = [{ name: 'Ann' }]
    expect(
      wordRackMessages([{ type: 'scored', player: 0, words: [{ text: 'CAT', score: 5 }], total: 5 }], players),
    ).toBe('Ann played CAT for 5 points.')
    expect(
      wordRackMessages([{ type: 'scored', player: 0, words: [{ text: 'A', score: 1 }], total: 1 }], players),
    ).toBe('Ann played A for 1 point.')
    expect(wordRackMessages([{ type: 'exchanged', player: 0, count: 2 }], players)).toBe('Ann exchanged 2 tiles.')
  })
})
