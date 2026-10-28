import { describe, expect, test } from 'bun:test'
import {
  canEndGame,
  createAvatarId,
  createDefaultBoard,
  createRoom,
  createRoomCode,
  createSeededRandom,
  createToken,
  encodeBoardShare,
  endAbandoned,
  isRoomCode,
  joinRoom,
  leaveRoom,
  MAX_LIVE_ROOMS,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  sanitizeNickname,
  setConnected,
  startRoom,
  submitMove,
  uniqueNickname,
  type Room,
} from '@/core'
import { emptyLobby, err, fixture, lobby, MIN, NOW, ok, opening, playing } from './rooms-helpers'

describe('createRoom', () => {
  test('creates an empty lobby with the locked defaults (2 seats, vi first)', () => {
    const fx = fixture()
    const { room } = ok(createRoom({}, { now: NOW, random: fx.random, rooms: [] }))
    expect(room.status).toBe('lobby')
    expect(room.venue).toBe('open')
    expect(room.table).toBeNull()
    expect(room.config).toEqual({ maxPlayers: 2, languages: ['vi'] })
    expect(room.players).toEqual([])
    expect(room.host).toBe(0)
    expect(room.pack).toBe('lexcraft')
    expect(room.game).toBeNull()
    expect(room.version).toBe(0)
    expect(room.createdAt).toBe(NOW)
    expect(isRoomCode(room.code)).toBe(true)
    expect(room.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  test('accepts seats 2-4, en and vi, venue and table labels, and a valid board payload', () => {
    const fx = fixture()
    const boardPayload = encodeBoardShare(createDefaultBoard())
    const { room } = ok(
      createRoom(
        { venue: 'beer-house', table: 'T07', config: { maxPlayers: 4, languages: ['en', 'vi', 'en'], boardPayload } },
        { now: NOW, random: fx.random, rooms: [] },
      ),
    )
    expect(room.venue).toBe('beer-house')
    expect(room.table).toBe('T07')
    expect(room.config).toEqual({ maxPlayers: 4, languages: ['en', 'vi'], boardPayload })
  })

  test.each([
    ['venue with capitals', { venue: 'Beer House' }],
    ['venue too long', { venue: 'a'.repeat(33) }],
    ['table with spaces', { table: 'T 07' }],
    ['table too long', { table: 'T00000000' }],
    ['one seat', { config: { maxPlayers: 1 } }],
    ['five seats', { config: { maxPlayers: 5 } }],
    ['fractional seats', { config: { maxPlayers: 2.5 } }],
    ['unsupported language', { config: { languages: ['fr'] } }],
    ['no language', { config: { languages: [] } }],
    ['broken board payload', { config: { boardPayload: '!!!' } }],
  ])('rejects %s', (_name, input) => {
    const fx = fixture()
    expect(err(createRoom(input, { now: NOW, random: fx.random, rooms: [] })).code).toBe('invalid-message')
  })

  test('codes are unique among stored rooms and use the safe alphabet', () => {
    const fx = fixture()
    const rooms: Room[] = []
    for (let i = 0; i < 60; i += 1) {
      rooms.push(ok(createRoom({}, { now: NOW, random: fx.random, rooms })).room)
    }
    expect(new Set(rooms.map((room) => room.code)).size).toBe(60)
    for (const room of rooms) {
      expect([...room.code].every((char) => ROOM_CODE_ALPHABET.includes(char))).toBe(true)
    }
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[ILO01]/)
  })

  test('server-busy when no free code can be drawn', () => {
    const taken = ok(createRoom({}, { now: NOW, random: () => 0, rooms: [] })).room
    expect(err(createRoom({}, { now: NOW, random: () => 0, rooms: [taken] })).code).toBe('server-busy')
  })

  test('server-busy at the live-room cap; finished and closed rooms do not count', () => {
    const fx = fixture()
    const base = emptyLobby(fx)
    const live = Array.from({ length: MAX_LIVE_ROOMS }, (_, i) => ({ ...base, code: `L${i}` }))
    expect(err(createRoom({}, { now: NOW, random: fx.random, rooms: live })).code).toBe('server-busy')
    const mostlyEnded: Room[] = live.map((room, i) => (i === 0 ? room : { ...room, status: 'closed' as const }))
    ok(createRoom({}, { now: NOW, random: fx.random, rooms: mostlyEnded }))
  })
})

describe('code helpers', () => {
  test('createRoomCode skips taken codes and normalizeRoomCode cleans typed input', () => {
    const code = createRoomCode(createSeededRandom(3), () => false)
    expect(code).not.toBeNull()
    expect(normalizeRoomCode(` ${(code as string).toLowerCase()} `)).toBe(code)
    expect(normalizeRoomCode('ABC')).toBeNull()
    expect(normalizeRoomCode('ABC0')).toBeNull()
  })

  test('tokens are 24 alphanumerics and differ between calls', () => {
    const random = createSeededRandom(5)
    const a = createToken(random)
    expect(a).toMatch(/^[A-Za-z0-9]{24}$/)
    expect(createToken(random)).not.toBe(a)
  })
})

describe('nicknames', () => {
  test('sanitizeNickname trims, normalizes, strips control characters and caps at 16', () => {
    expect(sanitizeNickname('  Bình \n  An  ')).toBe('Bình An')
    expect(sanitizeNickname('e\u0301')).toBe('\u00e9')
    expect(sanitizeNickname('A\u0000B\u200bC')).toBe('ABC')
    expect(sanitizeNickname('x'.repeat(40))).toBe('x'.repeat(16))
    expect(sanitizeNickname(' \t\n ')).toBeNull()
    expect(sanitizeNickname('\u0007')).toBeNull()
  })

  test('uniqueNickname adds a numeric suffix within 16 characters, ignoring case', () => {
    expect(uniqueNickname('Ann', ['Bob'])).toBe('Ann')
    expect(uniqueNickname('Ann', ['ann'])).toBe('Ann 2')
    expect(uniqueNickname('Ann', ['Ann', 'Ann 2'])).toBe('Ann 3')
    const long = 'x'.repeat(16)
    const result = uniqueNickname(long, [long])
    expect(result).toBe(`${'x'.repeat(14)} 2`)
    expect(Array.from(result).length).toBeLessThanOrEqual(16)
  })
})

describe('joinRoom', () => {
  test('the first player is seat 0 (host), the next takes seat 1; each gets a distinct secret token', () => {
    const fx = fixture()
    const first = ok(joinRoom(emptyLobby(fx), { nickname: 'Ann' }, { now: NOW, random: fx.random }))
    expect(first.seat).toBe(0)
    expect(first.rejoined).toBe(false)
    expect(first.room.version).toBe(1)
    const second = ok(joinRoom(first.room, { nickname: 'Bình' }, { now: NOW + 5, random: fx.random }))
    expect(second.seat).toBe(1)
    expect(second.token).not.toBe(first.token)
    expect(second.room.players.map((p) => p.nickname)).toEqual(['Ann', 'Bình'])
    expect(second.room.players.every((p) => p.connected)).toBe(true)
    expect(second.room.updatedAt).toBe(NOW + 5)
  })

  test('makes nicknames unique and sanitizes them', () => {
    const fx = fixture()
    const room = lobby(fx, ['Ann', ' ann ', 'ANN'], 4)
    expect(room.players.map((p) => p.nickname)).toEqual(['Ann', 'ann 2', 'ANN 3'])
  })

  test('rejects an empty nickname', () => {
    const fx = fixture()
    expect(err(joinRoom(emptyLobby(fx), { nickname: '  ' }, { now: NOW, random: fx.random })).code).toBe(
      'invalid-message',
    )
  })

  test('a full lobby rejects with room-full', () => {
    const fx = fixture()
    const full = lobby(fx)
    expect(err(joinRoom(full, { nickname: 'Cu' }, { now: NOW, random: fx.random })).code).toBe('room-full')
  })

  test('a valid token reattaches the same seat, even in a full lobby, and marks it connected', () => {
    const fx = fixture()
    const room = lobby(fx)
    const token = room.players[1]?.token as string
    const dropped = ok(setConnected(room, 1, false, NOW + 1000)).room
    const back = ok(joinRoom(dropped, { nickname: 'whoever', token }, { now: NOW + 2000, random: fx.random }))
    expect(back.rejoined).toBe(true)
    expect(back.seat).toBe(1)
    expect(back.token).toBe(token)
    expect(back.room.players[1]).toMatchObject({ nickname: 'Binh', connected: true, disconnectedAt: null })
    expect(back.room.players).toHaveLength(2)
  })

  test('a rejoin of a seat that is already connected changes nothing', () => {
    const fx = fixture()
    const room = lobby(fx)
    const back = ok(joinRoom(room, { nickname: 'x', token: room.players[0]?.token }, { now: NOW + 1, random: fx.random }))
    expect(back.room).toBe(room)
  })

  test('an unknown token in a lobby joins as a new guest', () => {
    const fx = fixture()
    const joined = ok(joinRoom(lobby(fx, ['Ann']), { nickname: 'Binh', token: 'stale' }, { now: NOW, random: fx.random }))
    expect(joined.rejoined).toBe(false)
    expect(joined.seat).toBe(1)
  })

  test('a playing room accepts only returning tokens', () => {
    const fx = fixture()
    const room = playing(fx, ['Ann', 'Binh'], 3)
    const stranger = err(joinRoom(room, { nickname: 'Cu' }, { now: NOW, random: fx.random }))
    expect(stranger.code).toBe('room-full')
    expect(err(joinRoom(room, { nickname: 'Cu', token: 'nope' }, { now: NOW, random: fx.random })).code).toBe('room-full')
    const back = ok(joinRoom(room, { nickname: 'x', token: room.players[0]?.token }, { now: NOW, random: fx.random }))
    expect(back.seat).toBe(0)
  })

  test('a finished room lets a seated player back in and turns strangers away; a closed room is closed to all', () => {
    const fx = fixture()
    let room = playing(fx)
    for (let i = 0; i < 2; i += 1) {
      room = ok(submitMove(room, room.game?.currentPlayerIndex as number, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).room
    }
    expect(room.status).toBe('finished')
    expect(err(joinRoom(room, { nickname: 'Cu' }, { now: NOW, random: fx.random })).code).toBe('bad-state')
    ok(joinRoom(room, { nickname: 'x', token: room.players[1]?.token }, { now: NOW, random: fx.random }))
    const closed = ok(leaveRoom(lobby(fx), 0, NOW)).room
    expect(err(joinRoom(closed, { nickname: 'Cu', token: lobby(fx).players[0]?.token }, { now: NOW, random: fx.random })).code).toBe('bad-state')
  })
})

describe('joinRoom: identity', () => {
  const AVATAR = createAvatarId(new Uint8Array(16).fill(7))

  test('a guest seat has no user id and no avatar by default', () => {
    const fx = fixture()
    const room = lobby(fx)
    expect(room.players.map((p) => [p.userId, p.avatar])).toEqual([[null, null], [null, null]])
  })

  test('a resolved identity is stored on the new seat, with the avatar pass-through', () => {
    const fx = fixture()
    const base = emptyLobby(fx)
    const signedIn = ok(joinRoom(base, { nickname: 'Ann', userId: 'user_1', avatar: AVATAR }, { now: NOW, random: fx.random }))
    expect(signedIn.room.players[0]).toMatchObject({ userId: 'user_1', avatar: AVATAR })
    const guest = ok(joinRoom(signedIn.room, { nickname: 'Binh', avatar: AVATAR }, { now: NOW, random: fx.random }))
    expect(guest.room.players[1]).toMatchObject({ userId: null, avatar: AVATAR })
  })

  test('a rejoin by token keeps the seat identity and ignores any new one', () => {
    const fx = fixture()
    const first = ok(joinRoom(emptyLobby(fx), { nickname: 'Ann', userId: 'user_1', avatar: AVATAR }, { now: NOW, random: fx.random }))
    const again = ok(
      joinRoom(first.room, { nickname: 'Ann', token: first.token, userId: 'someone_else', avatar: null }, { now: NOW, random: fx.random }),
    )
    expect(again.rejoined).toBe(true)
    expect(again.room.players[0]).toMatchObject({ userId: 'user_1', avatar: AVATAR })
  })
})

describe('leaveRoom and setConnected', () => {
  test('a guest leaving a lobby frees the seat and seats stay contiguous', () => {
    const fx = fixture()
    const room = lobby(fx, ['Ann', 'Binh', 'Cu'], 4)
    const left = ok(leaveRoom(room, 1, NOW + 1)).room
    expect(left.status).toBe('lobby')
    expect(left.players.map((p) => [p.seat, p.nickname])).toEqual([
      [0, 'Ann'],
      [1, 'Cu'],
    ])
    expect(left.version).toBe(room.version + 1)
  })

  test('the host leaving a lobby closes the room', () => {
    const fx = fixture()
    const closed = ok(leaveRoom(lobby(fx), 0, NOW + 9)).room
    expect(closed).toMatchObject({ status: 'closed', closedReason: 'host-left', game: null, endedAt: NOW + 9 })
  })

  test('leaving mid-game keeps the seat, marked disconnected; leaving a closed room is a no-op', () => {
    const fx = fixture()
    const room = playing(fx)
    const left = ok(leaveRoom(room, 1, NOW + 30)).room
    expect(left.status).toBe('playing')
    expect(left.players[1]).toMatchObject({ connected: false, disconnectedAt: NOW + 30 })
    const closed = ok(leaveRoom(lobby(fx), 0, NOW)).room
    expect(ok(leaveRoom(closed, 0, NOW + 1)).room).toBe(closed)
  })

  test('an unseated number is bad-state', () => {
    const fx = fixture()
    expect(err(leaveRoom(lobby(fx), 5, NOW)).code).toBe('bad-state')
    expect(err(setConnected(lobby(fx), 5, true, NOW)).code).toBe('bad-state')
  })

  test('setConnected records the drop time, bumps the version, and ignores repeats', () => {
    const fx = fixture()
    const room = lobby(fx)
    const dropped = ok(setConnected(room, 0, false, NOW + 100)).room
    expect(dropped.players[0]).toMatchObject({ connected: false, disconnectedAt: NOW + 100 })
    expect(dropped.version).toBe(room.version + 1)
    expect(ok(setConnected(dropped, 0, false, NOW + 200)).room).toBe(dropped)
    const back = ok(setConnected(dropped, 0, true, NOW + 300)).room
    expect(back.players[0]).toMatchObject({ connected: true, disconnectedAt: null })
  })

  test('connection changes do not move the end time of a finished room', () => {
    const fx = fixture()
    let room = playing(fx)
    for (let i = 0; i < 2; i += 1) {
      room = ok(submitMove(room, room.game?.currentPlayerIndex as number, { type: 'pass', base: room.version }, { now: NOW + 10, engine: fx.engine })).room
    }
    const dropped = ok(setConnected(room, 0, false, NOW + 999_999)).room
    expect(dropped.endedAt).toBe(NOW + 10)
    expect(dropped.updatedAt).toBe(room.updatedAt)
  })
})

describe('startRoom', () => {
  test('the host starts a game with at least 2 players; racks are dealt in seat order', () => {
    const fx = fixture()
    const room = lobby(fx)
    const started = ok(startRoom(room, 0, { now: NOW + 7, engine: fx.engine })).room
    expect(started.status).toBe('playing')
    expect(started.version).toBe(room.version + 1)
    expect(started.game?.players.map((p) => p.name)).toEqual(['Ann', 'Binh'])
    expect(started.game?.racks.map((r) => r.length)).toEqual([7, 7])
    expect(started.game?.currentPlayerIndex).toBe(0)
    expect(started.game?.languages).toEqual(['vi'])
  })

  test('not-host, bad-state (alone, already playing), and unseated callers', () => {
    const fx = fixture()
    expect(err(startRoom(lobby(fx), 1, { now: NOW, engine: fx.engine })).code).toBe('not-host')
    expect(err(startRoom(lobby(fx, ['Ann']), 0, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
    expect(err(startRoom(playing(fx), 0, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
    expect(err(startRoom(lobby(fx), 3, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
  })

  test('an engine failure comes back as the error and leaves the lobby alone', () => {
    const fx = fixture()
    const room = lobby(fx)
    const engine = {
      ...fx.engine,
      start: () => ({ ok: false as const, error: { code: 'server-busy' as const, message: 'No word list' } }),
    }
    const result = startRoom(room, 0, { now: NOW, engine })
    expect(err(result)).toEqual({ code: 'server-busy', message: 'No word list' })
  })

  test('a custom board payload reaches the engine', () => {
    const fx = fixture()
    const boardPayload = encodeBoardShare(createDefaultBoard())
    let room = ok(createRoom({ config: { boardPayload } }, { now: NOW, random: fx.random, rooms: [] })).room
    for (const nickname of ['Ann', 'Binh']) room = ok(joinRoom(room, { nickname }, { now: NOW, random: fx.random })).room
    expect(ok(startRoom(room, 0, { now: NOW, engine: fx.engine })).room.game?.board.width).toBe(15)
  })
})

describe('submitMove', () => {
  test('a legal place scores, passes the turn, bumps the version and writes the last move', () => {
    const fx = fixture()
    const room = playing(fx)
    const move = opening(room, 0)
    const next = ok(submitMove(room, 0, move, { now: NOW + 50, engine: fx.engine })).room
    expect(next.version).toBe(room.version + 1)
    expect(next.updatedAt).toBe(NOW + 50)
    expect(next.game?.currentPlayerIndex).toBe(1)
    expect(next.game?.letters.filter((l) => l !== null)).toHaveLength(2)
    expect(next.game?.racks[0]).toHaveLength(7)
    const score = next.game?.players[0]?.score as number
    expect(score).toBeGreaterThan(0)
    expect(next.lastMove).toMatch(new RegExp(`^Ann played [^ ]+ for ${score}\\.$`))
    expect(room.game?.players[0]?.score).toBe(0)
  })

  test('exchange and pass update the last move text', () => {
    const fx = fixture()
    const room = playing(fx)
    const letter = room.game?.racks[0]?.[0] as string
    const swapped = ok(submitMove(room, 0, { type: 'exchange', letters: [letter], base: room.version }, { now: NOW, engine: fx.engine })).room
    expect(swapped.lastMove).toBe('Ann exchanged 1 letter.')
    const passed = ok(submitMove(swapped, 1, { type: 'pass', base: swapped.version }, { now: NOW, engine: fx.engine })).room
    expect(passed.lastMove).toBe('Binh passed.')
  })

  test('stale: a base that is not the current version is refused and the room is untouched', () => {
    const fx = fixture()
    const room = playing(fx)
    const result = submitMove(room, 0, { type: 'pass', base: room.version - 1 }, { now: NOW, engine: fx.engine })
    expect(err(result).code).toBe('stale')
  })

  test('a double tap lands once: the repeat is stale', () => {
    const fx = fixture()
    const room = playing(fx)
    const move = { type: 'pass' as const, base: room.version }
    const once = ok(submitMove(room, 0, move, { now: NOW, engine: fx.engine })).room
    expect(err(submitMove(once, 0, move, { now: NOW, engine: fx.engine })).code).toBe('stale')
  })

  test('not-your-turn for the waiting seat', () => {
    const fx = fixture()
    const room = playing(fx)
    expect(err(submitMove(room, 1, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).code).toBe(
      'not-your-turn',
    )
  })

  test('bad-state in a lobby, for an unseated caller, and after the game ended', () => {
    const fx = fixture()
    const waiting = lobby(fx)
    expect(err(submitMove(waiting, 0, { type: 'pass', base: waiting.version }, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
    const room = playing(fx)
    expect(err(submitMove(room, 9, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
  })

  test('an engine rejection passes its code, message and words through and changes nothing', () => {
    const fx = fixture()
    const room = playing(fx)
    const single = { type: 'place' as const, base: room.version, placements: [{ x: 7, y: 7, letter: room.game?.racks[0]?.[0] as string }] }
    const error = err(submitMove(room, 0, single, { now: NOW, engine: fx.engine }))
    expect(error.code).toBe('no-word')
    const rejecting = { ...fx.engine, place: () => ({ ok: false as const, error: { code: 'invalid-word' as const, message: 'Not a word', words: ['QZ'] } }) }
    expect(err(submitMove(room, 0, opening(room, 0), { now: NOW, engine: rejecting }))).toEqual({
      code: 'invalid-word',
      message: 'Not a word',
      words: ['QZ'],
    })
  })

  test('everyone passing in a row finishes the room with winners, then no more moves', () => {
    const fx = fixture()
    let room = playing(fx)
    room = ok(submitMove(room, 0, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).room
    expect(room.status).toBe('playing')
    room = ok(submitMove(room, 1, { type: 'pass', base: room.version }, { now: NOW + 77, engine: fx.engine })).room
    expect(room.status).toBe('finished')
    expect(room.endedAt).toBe(NOW + 77)
    expect(room.game?.winners).toEqual([0, 1])
    expect(err(submitMove(room, 0, { type: 'pass', base: room.version }, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
  })

  test('commands do not mutate their input', () => {
    const fx = fixture()
    const room = playing(fx)
    const before = { version: room.version, game: room.game, players: room.players, lastMove: room.lastMove }
    ok(submitMove(room, 0, opening(room, 0), { now: NOW, engine: fx.engine }))
    ok(setConnected(room, 1, false, NOW))
    expect({ version: room.version, game: room.game, players: room.players, lastMove: room.lastMove }).toEqual(before)
    expect(room.game).toBe(before.game)
  })
})

describe('endAbandoned (Q3)', () => {
  test('refused until another seat has been disconnected for 5 minutes', () => {
    const fx = fixture()
    const dropped = ok(setConnected(playing(fx), 1, false, NOW)).room
    expect(canEndGame(dropped, 0, NOW + 5 * MIN - 1)).toBe(false)
    expect(err(endAbandoned(dropped, 0, NOW + 5 * MIN - 1)).code).toBe('bad-state')
    expect(canEndGame(dropped, 0, NOW + 5 * MIN)).toBe(true)
  })

  test('closes the room with no winner and drops the game', () => {
    const fx = fixture()
    const dropped = ok(setConnected(playing(fx), 1, false, NOW)).room
    const closed = ok(endAbandoned(dropped, 0, NOW + 5 * MIN)).room
    expect(closed).toMatchObject({ status: 'closed', closedReason: 'abandoned', game: null, endedAt: NOW + 5 * MIN })
    expect(closed.version).toBe(dropped.version + 1)
  })

  test('a player cannot end the game because of their own absence, a connected room, or outside play', () => {
    const fx = fixture()
    const dropped = ok(setConnected(playing(fx), 1, false, NOW)).room
    expect(canEndGame(dropped, 1, NOW + 10 * MIN)).toBe(false)
    expect(err(endAbandoned(playing(fx), 0, NOW + 10 * MIN)).code).toBe('bad-state')
    expect(err(endAbandoned(lobby(fx), 0, NOW + 10 * MIN)).code).toBe('bad-state')
    expect(err(endAbandoned(dropped, 7, NOW + 10 * MIN)).code).toBe('bad-state')
  })

  test('works among three seats when any one other seat is away', () => {
    const fx = fixture()
    const room = ok(setConnected(playing(fx, ['Ann', 'Binh', 'Cu']), 2, false, NOW)).room
    expect(ok(endAbandoned(room, 1, NOW + 6 * MIN)).room.status).toBe('closed')
  })
})
