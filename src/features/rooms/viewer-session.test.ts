import { describe, expect, test } from 'bun:test'
import {
  createRoom,
  createSeededRandom,
  createStubRoomEngine,
  END_GAME_AFTER_MS,
  joinRoom,
  setConnected,
  startRoom,
  submitMove,
  viewFor,
  type Room,
  type RoomView,
} from '@/core'
import {
  awayPlayers,
  createOnlineState,
  currentPlayerName,
  isMyTurn,
  onlineReducer,
  roomBoard,
  toTableGame,
  toViewerSession,
} from './viewer-session'

const NOW = 1_700_000_000_000
const random = createSeededRandom(5)
const engine = createStubRoomEngine({ random: createSeededRandom(6) })

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok: ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

function playingRoom(): Room {
  let room = ok(createRoom({ venue: 'beer-house', table: 'T07' }, { now: NOW, random, rooms: [] })).room
  for (const nickname of ['Ann', 'Binh']) room = ok(joinRoom(room, { nickname }, { now: NOW, random })).room
  return ok(startRoom(room, 0, { now: NOW, engine })).room
}

const room = playingRoom()
const viewA = viewFor(room, 0)
const viewB = viewFor(room, 1)

describe('toViewerSession', () => {
  test('null in the lobby', () => {
    const lobby = ok(createRoom({}, { now: NOW, random, rooms: [] })).room
    expect(toViewerSession(viewFor(lobby, 0))).toBeNull()
    expect(toTableGame(viewFor(lobby, 0))).toBeNull()
  })

  test('the viewer sees only their own rack, in their own slot', () => {
    const hidden = room.game?.racks[0] ?? []
    const session = toViewerSession(viewB)
    expect(session).not.toBeNull()
    const game = session?.game
    expect(game?.racks[1]).toEqual(viewB.myRack)
    expect(game?.racks[0]).toEqual([])
    expect(game?.currentPlayerIndex).toBe(1)
    // Nothing of seat 0's rack (or the bag's letters) is anywhere in the adapted game.
    const text = JSON.stringify({ racks: game?.racks, bag: game?.bag, players: game?.players })
    expect(text).not.toContain(JSON.stringify(hidden))
    expect(game?.bag.length).toBe(viewB.game?.bagCount ?? -1)
    expect(game?.bag.every((letter) => letter === '')).toBe(true)
  })

  test('names, scores and board come from the view', () => {
    const game = toViewerSession(viewA)?.game
    expect(game?.players.map((player) => player.name)).toEqual(['Ann', 'Binh'])
    expect(game?.board.width).toBe(15)
    expect(game?.letters).toEqual(viewA.game?.letters ?? [])
    expect(game?.status).toBe('in-progress')
  })

  test('table game keeps the real current player; the viewer game uses the viewer seat', () => {
    expect(toTableGame(viewB)?.currentPlayerIndex).toBe(0)
    expect(toViewerSession(viewB)?.game.currentPlayerIndex).toBe(1)
    expect(isMyTurn(viewA)).toBe(true)
    expect(isMyTurn(viewB)).toBe(false)
    expect(currentPlayerName(viewB)).toBe('Ann')
  })

  test('the room board is cached by payload so the Phaser view is not rebuilt', () => {
    expect(roomBoard(viewA.config)).toBe(roomBoard(viewB.config))
  })

  test('a finished room reads as finished', () => {
    const finished: RoomView = { ...viewA, status: 'finished', game: viewA.game && { ...viewA.game, winners: [0] } }
    expect(toTableGame(finished)?.status).toBe('finished')
    expect(toTableGame(finished)?.winners).toEqual([0])
  })
})

describe('online staging', () => {
  const stage = (state: NonNullable<ReturnType<typeof createOnlineState>>, action: Parameters<typeof onlineReducer>[1]) =>
    onlineReducer(state, action)

  test('staging works on my turn and is ignored otherwise', () => {
    const mine = createOnlineState(viewA)
    const theirs = createOnlineState(viewB)
    if (!mine || !theirs) throw new Error('expected a game')
    const picked = stage(mine, { type: 'stage', action: { type: 'toggle-tile', rackIndex: 0 } })
    expect(picked.session.draft.selected).toEqual([0])
    const ignored = stage(theirs, { type: 'stage', action: { type: 'toggle-tile', rackIndex: 0 } })
    expect(ignored.session.draft.selected).toEqual([])
  })

  test('play, exchange and pass are not reducer cases online', () => {
    const mine = createOnlineState(viewA)
    if (!mine) throw new Error('expected a game')
    for (const type of ['play', 'exchange', 'pass'] as const) {
      expect(stage(mine, { type: 'stage', action: { type } })).toBe(mine)
    }
  })

  test('a local error is shown on the session', () => {
    const mine = createOnlineState(viewA)
    if (!mine) throw new Error('expected a game')
    expect(stage(mine, { type: 'local-error', message: 'nope' }).session.error).toBe('nope')
  })

  test('an opponent connection blip keeps my staged tiles; a new move clears them', () => {
    const mine = createOnlineState(viewA)
    if (!mine) throw new Error('expected a game')
    const staged = [
      { type: 'toggle-tile', rackIndex: 0 },
      { type: 'tap-cell', x: 7, y: 7 },
    ].reduce(
      (state, action) => stage(state, { type: 'stage', action } as Parameters<typeof onlineReducer>[1]),
      mine,
    )
    expect(staged.session.draft.pending.length).toBe(1)

    const blip = ok(setConnected(room, 1, false, NOW + 1000)).room
    const kept = stage(staged, { type: 'view', view: viewFor(blip, 0) })
    expect(kept.session.draft.pending.length).toBe(1)
    expect(kept.view.players[1]?.connected).toBe(false)

    const move = ok(
      submitMove(room, 0, {
        type: 'place',
        base: room.version,
        placements: [
          { x: 7, y: 7, letter: room.game?.racks[0]?.[0] as string },
          { x: 8, y: 7, letter: room.game?.racks[0]?.[1] as string },
        ],
      }, { now: NOW + 2000, engine }),
    ).room
    const after = stage(staged, { type: 'view', view: viewFor(move, 0) })
    expect(after.session.draft.pending).toEqual([])
    expect(after.session.game.letters.filter((letter) => letter !== null).length).toBe(2)
    expect(isMyTurn(after.view)).toBe(false)
  })
})

describe('Q3 presence', () => {
  test('a player is "away" only after 5 minutes disconnected, and never the viewer', () => {
    const dropped = ok(setConnected(room, 1, false, NOW)).room
    const view = viewFor(dropped, 0)
    expect(awayPlayers(view, NOW + END_GAME_AFTER_MS - 1)).toEqual([])
    expect(awayPlayers(view, NOW + END_GAME_AFTER_MS)).toEqual([{ seat: 1, nickname: 'Binh' }])
    expect(awayPlayers(viewFor(dropped, 1), NOW + END_GAME_AFTER_MS * 2)).toEqual([])
  })

  test('nobody is away outside a running game', () => {
    expect(awayPlayers({ ...viewA, status: 'finished' }, NOW + END_GAME_AFTER_MS * 2)).toEqual([])
  })
})
