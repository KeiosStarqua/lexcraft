import { describe, expect, test } from 'bun:test'
import {
  createAvatarId,
  createDefaultBoard,
  createRoom,
  encodeBoardShare,
  joinRoom,
  leaveRoom,
  listOpenRooms,
  startRoom,
  submitMove,
  toListing,
  viewFor,
  type GameState,
  type Room,
  type RoomView,
} from '@/core'
import { emptyLobby, fixture, lobby, NOW, ok, opening, playing } from './rooms-helpers'

/** Every string in a JSON-able value, keys included. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((item) => strings(item, out))
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      out.push(key)
      strings(item, out)
    }
  }
  return out
}

/** Gives every seat other than `keep`, and the bag, recognizable letters, and new tokens. */
function withHiddenData(room: Room, keep: number): Room {
  const game = room.game as GameState
  const hiddenRack = ['Q', 'Z', 'X', 'J', 'K', 'W', 'Y']
  return {
    ...room,
    players: room.players.map((player) => ({
      ...player,
      token: `TOKEN${player.seat}secret`,
      userId: `USERID${player.seat}secret`,
    })),
    game: {
      ...game,
      bag: Array.from({ length: game.bag.length }, (_, i) => 'QZXJKWY'[i % 7] as string),
      racks: game.racks.map((rack, seat) => (seat === keep ? rack : hiddenRack)),
    },
  }
}

describe('viewFor: privacy', () => {
  test('a seat view does not change when other seats racks, the bag letters or any token change', () => {
    const fx = fixture()
    const room = playing(fx, ['Ann', 'Binh', 'Cu'])
    for (const seat of [0, 1, 2]) {
      expect(viewFor(withHiddenData(room, seat), seat)).toEqual(viewFor(room, seat))
    }
  })

  test('the JSON of a view carries no token, no opponent rack and no bag letters', () => {
    const fx = fixture()
    const room = withHiddenData(playing(fx, ['Ann', 'Binh']), 0)
    const opponent = room.game?.racks[1] as string[]
    for (const seat of [0, 1]) {
      const view = viewFor(room, seat)
      const json = JSON.stringify(view)
      for (const player of room.players) {
        expect(json).not.toContain(player.token)
        expect(json).not.toContain(player.userId as string)
      }
      expect(json).not.toContain('secret')
      expect(json).not.toContain('USERID')
      expect(json).not.toContain('ticket')
      const hidden = seat === 0 ? opponent : (room.game?.racks[0] as string[])
      expect(json).not.toContain(JSON.stringify(hidden))
      expect(json).not.toContain(JSON.stringify(room.game?.bag.slice(0, 3)))
      expect(view.myRack).toEqual(room.game?.racks[seat] as string[])
      expect(view.game?.bagCount).toBe(room.game?.bag.length as number)
      expect(view.game?.rackCounts).toEqual([7, 7])
    }
    // A viewer of seat 1 sees seat 1's rack, not seat 0's.
    expect(viewFor(room, 1).myRack).not.toEqual(viewFor(room, 0).myRack)
  })

  test('the view has exactly the documented fields, so nothing else can leak', () => {
    const fx = fixture()
    const view = viewFor(playing(fx), 0)
    expect(Object.keys(view).sort()).toEqual(
      ['v', 'code', 'venue', 'table', 'status', 'closedReason', 'version', 'mySeat', 'host', 'config', 'players', 'game', 'myRack', 'challenge'].sort(),
    )
    expect(Object.keys(view.players[0] as object).sort()).toEqual(
      ['seat', 'nickname', 'avatar', 'connected', 'disconnectedAt', 'score'].sort(),
    )
    expect(Object.keys(view.game as object).sort()).toEqual(
      ['letters', 'currentPlayerIndex', 'passStreak', 'bagCount', 'rackCounts', 'winners', 'lastMove'].sort(),
    )
    expect(Object.keys(view.config).sort()).toEqual(['languages', 'maxPlayers'])
    expect(strings(view)).not.toContain('token')
    expect(strings(view)).not.toContain('userId')
    expect(strings(view)).not.toContain('ticket')
  })

  test('the view is a copy: later room changes do not alter an earlier snapshot', () => {
    const fx = fixture()
    const room = playing(fx)
    const view = viewFor(room, 0)
    const before = JSON.stringify(view)
    ok(submitMove(room, 0, opening(room, 0), { now: NOW, engine: fx.engine }))
    expect(JSON.stringify(view)).toBe(before)
  })
})

describe('viewFor: identity', () => {
  test('shows each seat\'s public avatar id and nothing that identifies the account', () => {
    const fx = fixture()
    const avatar = createAvatarId(new Uint8Array(16).fill(9))
    let room = emptyLobby(fx)
    room = ok(joinRoom(room, { nickname: 'Ann', userId: 'user_secret_1', avatar }, { now: NOW, random: fx.random })).room
    room = ok(joinRoom(room, { nickname: 'Binh' }, { now: NOW, random: fx.random })).room
    for (const seat of [0, 1]) {
      const view = viewFor(room, seat)
      expect(view.players.map((p) => p.avatar)).toEqual([avatar, null])
      expect(JSON.stringify(view)).not.toContain('user_secret_1')
    }
    const listing = JSON.stringify(listOpenRooms([lobbyWithRoom(room)], 'beer-house'))
    expect(listing).not.toContain('user_secret_1')
  })
})

const lobbyWithRoom = (room: Room): Room => ({ ...room, players: room.players.slice(0, 1) })

describe('viewFor: content', () => {
  test('lobby: no game, empty rack, null scores, host and my seat', () => {
    const fx = fixture()
    const room = lobby(fx)
    const view: RoomView = viewFor(room, 1)
    expect(view).toMatchObject({
      v: 1,
      code: room.code,
      venue: 'beer-house',
      table: 'T07',
      status: 'lobby',
      version: room.version,
      mySeat: 1,
      host: 0,
      game: null,
      myRack: [],
      closedReason: null,
    })
    expect(view.players).toEqual([
      { seat: 0, nickname: 'Ann', avatar: null, connected: true, disconnectedAt: null, score: null },
      { seat: 1, nickname: 'Binh', avatar: null, connected: true, disconnectedAt: null, score: null },
    ])
  })

  test('playing: board letters, turn, scores, last move, own rack', () => {
    const fx = fixture()
    const room = playing(fx)
    const next = ok(submitMove(room, 0, opening(room, 0), { now: NOW, engine: fx.engine })).room
    const view = viewFor(next, 1)
    expect(view.status).toBe('playing')
    expect(view.game?.currentPlayerIndex).toBe(1)
    expect(view.game?.letters.filter((l) => l !== null)).toHaveLength(2)
    expect(view.game?.lastMove).toBe(next.lastMove)
    expect(view.players[0]?.score).toBe(next.game?.players[0]?.score as number)
    expect(view.players[1]?.score).toBe(0)
    expect(view.myRack).toEqual(next.game?.racks[1] as string[])
  })

  test('finished: winners are listed; closed: no game, reason shown', () => {
    const fx = fixture()
    let room = playing(fx)
    for (let i = 0; i < 2; i += 1) {
      room = ok(submitMove(room, i, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).room
    }
    const done = viewFor(room, 0)
    expect(done.status).toBe('finished')
    expect(done.game?.winners).toEqual([0, 1])
    const closed = viewFor(ok(leaveRoom(lobby(fx), 0, NOW)).room, 1)
    expect(closed).toMatchObject({ status: 'closed', closedReason: 'host-left', game: null, myRack: [] })
  })

  test('a custom board payload is carried in the config only', () => {
    const fx = fixture()
    const boardPayload = encodeBoardShare(createDefaultBoard())
    let room = ok(createRoom({ config: { boardPayload } }, { now: NOW, random: fx.random, rooms: [] })).room
    for (const nickname of ['Ann', 'Binh']) room = ok(joinRoom(room, { nickname }, { now: NOW, random: fx.random })).room
    const view = viewFor(ok(startRoom(room, 0, { now: NOW, engine: fx.engine })).room, 0)
    expect(view.config.boardPayload).toBe(boardPayload)
    expect(view.game?.letters).toHaveLength(15 * 15)
  })

  test('the view stays JSON round-trippable', () => {
    const fx = fixture()
    const view = viewFor(playing(fx), 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})

describe('open room listing', () => {
  function open(fx: ReturnType<typeof fixture>, venue: string, table: string | null, now: number, host = 'Ann'): Room {
    const created = ok(createRoom({ venue, table, config: { languages: ['en'] } }, { now, random: fx.random, rooms: [] })).room
    return ok(joinRoom(created, { nickname: host }, { now, random: fx.random })).room
  }

  test('lists only lobby rooms of the venue with a free seat and a host, without secrets', () => {
    const fx = fixture()
    const a = open(fx, 'beer-house', 'T07', NOW)
    const full = lobby(fx)
    const playingRoom = playing(fx)
    const otherVenue = open(fx, 'other', 'T01', NOW)
    const empty = emptyLobby(fx)
    const rows = listOpenRooms([a, full, playingRoom, otherVenue, empty], 'beer-house')
    expect(rows).toEqual([
      { code: a.code, host: 'Ann', table: 'T07', seats: 1, maxPlayers: 2, languages: ['en'], createdAt: NOW },
    ])
    expect(toListing(full)).toBeNull()
    expect(JSON.stringify(rows)).not.toContain(a.players[0]?.token as string)
  })

  test('same table first, then newest first, at most 20', () => {
    const fx = fixture()
    const older = open(fx, 'beer-house', 'T07', NOW)
    const newer = open(fx, 'beer-house', 'T08', NOW + 10)
    const newest = open(fx, 'beer-house', 'T09', NOW + 20)
    expect(listOpenRooms([older, newer, newest], 'beer-house').map((r) => r.code)).toEqual([newest.code, newer.code, older.code])
    expect(listOpenRooms([older, newer, newest], 'beer-house', { table: 'T07' })[0]?.code).toBe(older.code)
    const many = Array.from({ length: 30 }, (_, i) => ({ ...older, code: `C${i}`, createdAt: NOW + i }))
    expect(listOpenRooms(many, 'beer-house')).toHaveLength(20)
    expect(listOpenRooms(many, 'beer-house', { limit: 3 })).toHaveLength(3)
  })

  test('a started room leaves the list', () => {
    const fx = fixture()
    const room = lobby(fx)
    expect(startRoom(room, 0, { now: NOW, engine: fx.engine }).ok).toBe(true)
    expect(listOpenRooms([ok(startRoom(room, 0, { now: NOW, engine: fx.engine })).room], 'beer-house')).toEqual([])
  })
})
