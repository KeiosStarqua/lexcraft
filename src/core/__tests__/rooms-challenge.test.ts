import { describe, expect, test } from 'bun:test'
import {
  agreeChallenge,
  allAgreed,
  buildMatchRecord,
  canEndGame,
  createRoom,
  endAbandoned,
  expireRooms,
  joinRoom,
  leaveRoom,
  parseClientMessage,
  parseMatchRecordInput,
  serialize,
  serializeMatchRecordInput,
  setChallenge,
  setConnected,
  startRoom,
  submitMove,
  viewFor,
  END_GAME_AFTER_MS,
  PLAYING_ABANDONED_MS,
  type Room,
  type RoomView,
} from '@/core'
import { err, fixture, type Fixture, MIN, NOW, ok, opening } from './rooms-helpers'

const BEER = 'Người thua mời người thắng một ly bia'

/** A two-seat lobby holding a Friendly Bet proposal; `signedIn` gives the seats user ids. */
function betLobby(fx: Fixture, signedIn = false, description = BEER): Room {
  let room = ok(
    createRoom(
      { venue: 'beer-house', table: 'T07', challenge: { mode: 'friendly-bet', description } },
      { now: NOW, random: fx.random, rooms: [] },
    ),
  ).room
  for (const [index, nickname] of ['Ann', 'Binh'].entries()) {
    room = ok(
      joinRoom(room, { nickname, userId: signedIn ? `user_${index}` : null }, { now: NOW + index, random: fx.random }),
    ).room
  }
  return room
}

const agree = (room: Room, seat: number, now = NOW + 10): Room =>
  ok(agreeChallenge(room, seat, { ageAffirmed: true }, now)).room

const start = (fx: Fixture, room: Room, now = NOW + 20): Room => ok(startRoom(room, 0, { now, engine: fx.engine })).room

const pass = (fx: Fixture, room: Room, seat: number, now: number): Room =>
  ok(submitMove(room, seat, { type: 'pass', base: room.version }, { now, engine: fx.engine })).room

/** Seat 0 opens (and so leads), then both pass: the game finishes with one winner. */
function decided(fx: Fixture, room: Room): Room {
  let r = ok(submitMove(room, 0, opening(room, 0), { now: NOW + 30, engine: fx.engine })).room
  r = pass(fx, r, 1, NOW + 40)
  return pass(fx, r, 0, NOW + 50)
}

/** Both pass at once: the game finishes level on 0-0. */
const tied = (fx: Fixture, room: Room): Room => pass(fx, pass(fx, room, 0, NOW + 30), 1, NOW + 40)

const plainRoom = (fx: Fixture, names: string[], maxPlayers = Math.max(2, names.length)): Room => {
  let room = ok(createRoom({ config: { maxPlayers } }, { now: NOW, random: fx.random, rooms: [] })).room
  for (const nickname of names) room = ok(joinRoom(room, { nickname }, { now: NOW, random: fx.random })).room
  return room
}

describe('createRoom: challenge', () => {
  test('defaults to plain Friendly with nobody agreed', () => {
    const fx = fixture()
    const { room } = ok(createRoom({}, { now: NOW, random: fx.random, rooms: [] }))
    expect(room.challenge).toEqual({ mode: 'friendly' })
    expect(room.startedAt).toBeNull()
    expect(room.outcome).toBeNull()
    const explicit = ok(createRoom({ challenge: { mode: 'friendly' } }, { now: NOW, random: fx.random, rooms: [] }))
    expect(explicit.room.challenge).toEqual({ mode: 'friendly' })
  })

  test('a Friendly Bet stores the cleaned description', () => {
    const fx = fixture()
    const { room } = ok(
      createRoom(
        { challenge: { mode: 'friendly-bet', description: '  Người thua   mời\ttrà  ' } },
        { now: NOW, random: fx.random, rooms: [] },
      ),
    )
    expect(room.challenge).toEqual({ mode: 'friendly-bet', description: 'Người thua mời trà' })
  })

  test('a long description is capped at 80 characters', () => {
    const fx = fixture()
    const { room } = ok(
      createRoom(
        { challenge: { mode: 'friendly-bet', description: 'a'.repeat(200) } },
        { now: NOW, random: fx.random, rooms: [] },
      ),
    )
    expect(room.challenge).toEqual({ mode: 'friendly-bet', description: 'a'.repeat(80) })
  })

  test.each([
    ['empty description', { mode: 'friendly-bet', description: '' }, 2],
    ['blank description', { mode: 'friendly-bet', description: ' \n\t ' }, 2],
    ['no description', { mode: 'friendly-bet' }, 2],
    ['bidi control in the description', { mode: 'friendly-bet', description: 'a\u202eb' }, 2],
    ['a description on plain friendly', { mode: 'friendly', description: 'x' }, 2],
    ['an unknown mode', { mode: 'wager', description: 'x' }, 2],
    ['three seats', { mode: 'friendly-bet', description: 'x' }, 3],
    ['four seats', { mode: 'friendly-bet', description: 'x' }, 4],
  ] as const)('refuses %s', (_name, challenge, maxPlayers) => {
    const fx = fixture()
    const result = createRoom(
      { config: { maxPlayers }, challenge: challenge as never },
      { now: NOW, random: fx.random, rooms: [] },
    )
    expect(err(result).code).toBe('challenge-invalid')
  })

  test('plain Friendly is fine with three or four seats', () => {
    const fx = fixture()
    for (const maxPlayers of [3, 4]) {
      const { room } = ok(createRoom({ config: { maxPlayers } }, { now: NOW, random: fx.random, rooms: [] }))
      expect(room.challenge.mode).toBe('friendly')
    }
  })

  test('a bad seat count is still reported as such, before the challenge', () => {
    const fx = fixture()
    const result = createRoom(
      { config: { maxPlayers: 9 }, challenge: { mode: 'friendly-bet', description: 'x' } },
      { now: NOW, random: fx.random, rooms: [] },
    )
    expect(err(result).code).toBe('invalid-message')
  })
})

describe('agreeChallenge', () => {
  test('a joiner agrees; the host counts as agreed from the proposal', () => {
    const fx = fixture()
    const room = betLobby(fx)
    expect(room.players.map((p) => p.agreedAt)).toEqual([null, null])
    expect(allAgreed(room)).toBe(false)
    const agreed = agree(room, 1, NOW + 10)
    expect(agreed.players.map((p) => p.agreedAt)).toEqual([null, NOW + 10])
    expect(agreed.version).toBe(room.version + 1)
    expect(allAgreed(agreed)).toBe(true)
  })

  test('refuses without ageAffirmed: true', () => {
    const fx = fixture()
    const room = betLobby(fx)
    for (const ageAffirmed of [false, undefined, 'true', 1, null]) {
      const result = agreeChallenge(room, 1, { ageAffirmed: ageAffirmed as never }, NOW)
      expect(err(result).code).toBe('challenge-invalid')
    }
    expect(room.players[1]?.agreedAt).toBeNull()
  })

  test('only the calling seat is changed; the host cannot agree for someone else', () => {
    const fx = fixture()
    const room = betLobby(fx)
    const byHost = ok(agreeChallenge(room, 0, { ageAffirmed: true }, NOW + 10)).room
    expect(byHost).toBe(room)
    expect(byHost.players[1]?.agreedAt).toBeNull()
    expect(allAgreed(byHost)).toBe(false)
    expect(err(startRoom(byHost, 0, { now: NOW, engine: fx.engine })).code).toBe('challenge-not-agreed')
  })

  test('a repeat is a no-op and keeps the first time', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1, NOW + 10)
    const again = ok(agreeChallenge(agreed, 1, { ageAffirmed: true }, NOW + 99)).room
    expect(again).toBe(agreed)
    expect(again.players[1]?.agreedAt).toBe(NOW + 10)
  })

  test('refuses an unseated caller and plain Friendly', () => {
    const fx = fixture()
    expect(err(agreeChallenge(betLobby(fx), 5, { ageAffirmed: true }, NOW)).code).toBe('bad-state')
    expect(err(agreeChallenge(plainRoom(fx, ['Ann']), 0, { ageAffirmed: true }, NOW)).code).toBe('bad-state')
  })

  test('agreement is frozen after start and after the game ends', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1, NOW + 10)
    const playing = start(fx, agreed)
    expect(err(agreeChallenge(playing, 1, { ageAffirmed: true }, NOW + 99)).code).toBe('bad-state')
    expect(playing.players.map((p) => p.agreedAt)).toEqual([null, NOW + 10])
    const done = decided(fx, playing)
    expect(err(agreeChallenge(done, 1, { ageAffirmed: true }, NOW + 99)).code).toBe('bad-state')
    expect(err(agreeChallenge({ ...done, status: 'closed' }, 1, { ageAffirmed: true }, NOW + 99)).code).toBe('bad-state')
  })
})

describe('setChallenge (host proposal)', () => {
  test('only the host, only in the lobby', () => {
    const fx = fixture()
    const room = betLobby(fx)
    expect(err(setChallenge(room, 1, { mode: 'friendly' }, NOW)).code).toBe('not-host')
    expect(err(setChallenge(room, 7, { mode: 'friendly' }, NOW)).code).toBe('bad-state')
    const playing = start(fx, agree(room, 1))
    expect(err(setChallenge(playing, 0, { mode: 'friendly-bet', description: 'khác' }, NOW)).code).toBe('bad-state')
    expect(playing.challenge).toEqual({ mode: 'friendly-bet', description: BEER })
  })

  test('a changed description clears every agreement', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1)
    expect(allAgreed(agreed)).toBe(true)
    const changed = ok(
      setChallenge(agreed, 0, { mode: 'friendly-bet', description: ' Người thua mời trà ' }, NOW + 30),
    ).room
    expect(changed.challenge).toEqual({ mode: 'friendly-bet', description: 'Người thua mời trà' })
    expect(changed.players.map((p) => p.agreedAt)).toEqual([null, null])
    expect(changed.version).toBe(agreed.version + 1)
    expect(allAgreed(changed)).toBe(false)
    expect(err(startRoom(changed, 0, { now: NOW, engine: fx.engine })).code).toBe('challenge-not-agreed')
    expect(allAgreed(agree(changed, 1))).toBe(true)
  })

  test('the same proposal changes nothing, agreements included', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1)
    const same = ok(setChallenge(agreed, 0, { mode: 'friendly-bet', description: `  ${BEER}  ` }, NOW + 30)).room
    expect(same).toBe(agreed)
    expect(allAgreed(same)).toBe(true)
  })

  test('switching to plain Friendly drops the description and the agreements; Start then needs none', () => {
    const fx = fixture()
    const friendly = ok(setChallenge(agree(betLobby(fx), 1), 0, { mode: 'friendly' }, NOW + 30)).room
    expect(friendly.challenge).toEqual({ mode: 'friendly' })
    expect(friendly.players.map((p) => p.agreedAt)).toEqual([null, null])
    expect(allAgreed(friendly)).toBe(true)
    expect(start(fx, friendly).status).toBe('playing')
  })

  test('switching a plain Friendly room to a bet needs agreement again', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann', 'Binh'])
    const bet = ok(setChallenge(room, 0, { mode: 'friendly-bet', description: BEER }, NOW + 5)).room
    expect(err(startRoom(bet, 0, { now: NOW, engine: fx.engine })).code).toBe('challenge-not-agreed')
  })

  test.each([
    ['empty', { mode: 'friendly-bet', description: '' }],
    ['control characters', { mode: 'friendly-bet', description: 'a\u0000b' }],
    ['unknown mode', { mode: 'other' }],
    ['description on friendly', { mode: 'friendly', description: 'x' }],
  ])('refuses an invalid proposal (%s) and leaves the room alone', (_name, input) => {
    const fx = fixture()
    const room = agree(betLobby(fx), 1)
    expect(err(setChallenge(room, 0, input as never, NOW + 30)).code).toBe('challenge-invalid')
    expect(room.challenge).toEqual({ mode: 'friendly-bet', description: BEER })
    expect(allAgreed(room)).toBe(true)
  })

  test('a bet cannot be proposed in a room that does not have exactly two seats', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann'], 3)
    expect(err(setChallenge(room, 0, { mode: 'friendly-bet', description: 'x' }, NOW)).code).toBe('challenge-invalid')
  })
})

describe('startRoom: agreement guard', () => {
  test('refused until every seat agreed, then it deals the game', () => {
    const fx = fixture()
    const room = betLobby(fx)
    expect(err(startRoom(room, 0, { now: NOW, engine: fx.engine })).code).toBe('challenge-not-agreed')
    const started = start(fx, agree(room, 1))
    expect(started.status).toBe('playing')
    expect(started.startedAt).toBe(NOW + 20)
    expect(started.players.map((p) => p.agreedAt)).toEqual([null, NOW + 10])
    expect(started.challenge).toEqual({ mode: 'friendly-bet', description: BEER })
  })

  test('the earlier guards win: only the host, and a lone host is a bad-state', () => {
    const fx = fixture()
    const room = betLobby(fx)
    expect(err(startRoom(room, 1, { now: NOW, engine: fx.engine })).code).toBe('not-host')
    const lone = ok(leaveRoom(room, 1, NOW)).room
    expect(err(startRoom(lone, 0, { now: NOW, engine: fx.engine })).code).toBe('bad-state')
  })

  test('plain Friendly starts exactly as before, with no agreement step', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann', 'Binh', 'Cu'])
    expect(ok(startRoom(room, 0, { now: NOW, engine: fx.engine })).room.status).toBe('playing')
  })
})

describe('leaving and rejoining the lobby', () => {
  test('a leaving seat takes its agreement with it; a new joiner starts unagreed', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1)
    const left = ok(leaveRoom(agreed, 1, NOW + 30)).room
    expect(left.players).toHaveLength(1)
    const again = ok(joinRoom(left, { nickname: 'Cu' }, { now: NOW + 40, random: fx.random })).room
    expect(again.players.map((p) => [p.nickname, p.agreedAt])).toEqual([
      ['Ann', null],
      ['Cu', null],
    ])
    expect(err(startRoom(again, 0, { now: NOW, engine: fx.engine })).code).toBe('challenge-not-agreed')
  })

  test('a seat that is not the leaver keeps its agreement when seats re-number', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann', 'Binh', 'Cu'], 4)
    const marked = { ...room, players: room.players.map((p) => (p.seat === 2 ? { ...p, agreedAt: NOW } : p)) }
    const left = ok(leaveRoom(marked, 1, NOW + 1)).room
    expect(left.players.map((p) => [p.nickname, p.seat, p.agreedAt])).toEqual([
      ['Ann', 0, null],
      ['Cu', 1, NOW],
    ])
  })

  test('a rejoin by token keeps the agreement', () => {
    const fx = fixture()
    const agreed = agree(betLobby(fx), 1)
    const token = agreed.players[1]?.token as string
    const dropped = ok(setConnected(agreed, 1, false, NOW + 30)).room
    const back = ok(joinRoom(dropped, { nickname: 'Binh', token }, { now: NOW + 40, random: fx.random })).room
    expect(back.players[1]?.agreedAt).toBe(NOW + 10)
    expect(allAgreed(back)).toBe(true)
  })
})

describe('outcome', () => {
  test('one winner: decided, with the winner and loser seats and every score', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx), 1)))
    expect(done.status).toBe('finished')
    expect(done.outcome).toMatchObject({ reason: 'completed', result: 'decided', winner: 0, loser: 1, winners: [0] })
    expect(done.outcome?.scores).toEqual(done.game?.players.map((p) => p.score) as number[])
    expect((done.outcome?.scores[0] as number) > (done.outcome?.scores[1] as number)).toBe(true)
  })

  test('the loser is seat 0 when seat 1 wins', () => {
    const fx = fixture()
    let room = start(fx, agree(betLobby(fx), 1))
    room = pass(fx, room, 0, NOW + 30)
    room = ok(submitMove(room, 1, opening(room, 1), { now: NOW + 40, engine: fx.engine })).room
    room = pass(fx, room, 0, NOW + 50)
    room = pass(fx, room, 1, NOW + 60)
    expect(room.outcome).toMatchObject({ result: 'decided', winner: 1, loser: 0 })
  })

  test('level scores: a tie with no winner or loser seat', () => {
    const fx = fixture()
    const done = tied(fx, start(fx, agree(betLobby(fx), 1)))
    expect(done.status).toBe('finished')
    expect(done.outcome).toEqual({
      reason: 'completed',
      result: 'tie',
      winner: null,
      loser: null,
      scores: [0, 0],
      winners: [0, 1],
    })
  })

  test('End game (Q3) is no_winner, with the scores at that moment', () => {
    const fx = fixture()
    let room = start(fx, agree(betLobby(fx), 1))
    room = ok(submitMove(room, 0, opening(room, 0), { now: NOW + 30, engine: fx.engine })).room
    const lead = room.game?.players[0]?.score as number
    expect(lead).toBeGreaterThan(0)
    const dropped = ok(setConnected(room, 1, false, NOW + 40)).room
    const at = NOW + 40 + END_GAME_AFTER_MS
    expect(canEndGame(dropped, 0, at)).toBe(true)
    const ended = ok(endAbandoned(dropped, 0, at)).room
    expect(ended.status).toBe('closed')
    expect(ended.game).toBeNull()
    expect(ended.outcome).toEqual({
      reason: 'ended',
      result: 'no_winner',
      winner: null,
      loser: null,
      scores: [lead, 0],
      winners: [],
    })
  })

  test('expiry while playing is no_winner; expiry in the lobby has no outcome', () => {
    const fx = fixture()
    let room = start(fx, agree(betLobby(fx), 1))
    for (const seat of [0, 1]) room = ok(setConnected(room, seat, false, NOW + 30)).room
    const swept = expireRooms([room], NOW + 30 + PLAYING_ABANDONED_MS)
    const expired = swept.closed[0] as Room
    expect(expired.closedReason).toBe('expired')
    expect(expired.outcome).toMatchObject({
      reason: 'expired',
      result: 'no_winner',
      winner: null,
      loser: null,
      scores: [0, 0],
    })

    const idle = expireRooms([betLobby(fx)], NOW + 31 * MIN).closed[0] as Room
    expect(idle.closedReason).toBe('expired')
    expect(idle.outcome).toBeNull()
    expect(idle.startedAt).toBeNull()
  })

  test('a host who leaves the lobby closes it with no outcome', () => {
    const fx = fixture()
    expect(ok(leaveRoom(betLobby(fx), 0, NOW + 5)).room.outcome).toBeNull()
  })

  test('plain Friendly rooms get an outcome too; three seats have a winner but no single loser', () => {
    const fx = fixture()
    let room = plainRoom(fx, ['Ann', 'Binh', 'Cu'])
    room = ok(startRoom(room, 0, { now: NOW + 1, engine: fx.engine })).room
    room = ok(submitMove(room, 0, opening(room, 0), { now: NOW + 2, engine: fx.engine })).room
    room = pass(fx, room, 1, NOW + 3)
    room = pass(fx, room, 2, NOW + 4)
    room = pass(fx, room, 0, NOW + 5)
    expect(room.status).toBe('finished')
    expect(room.outcome).toMatchObject({ result: 'decided', winner: 0, loser: null })
  })

  test('the outcome is frozen: later connection changes do not touch it', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx), 1)))
    const after = ok(setConnected(done, 1, false, NOW + 999)).room
    expect(after.outcome).toBe(done.outcome)
    expect(after.challenge).toBe(done.challenge)
  })

  test('no move can run in a finished room, so nothing else rewrites the outcome', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx), 1)))
    const result = submitMove(done, 1, { type: 'pass', base: done.version }, { now: NOW, engine: fx.engine })
    expect(err(result).code).toBe('bad-state')
  })
})

describe('viewFor: challenge', () => {
  test('the proposal, who agreed and no outcome show to both seats in the lobby', () => {
    const fx = fixture()
    const room = betLobby(fx)
    for (const seat of [0, 1]) {
      expect(viewFor(room, seat).challenge).toEqual({
        mode: 'friendly-bet',
        description: BEER,
        agreed: [true, false],
        allAgreed: false,
        outcome: null,
      })
    }
    const agreed = agree(room, 1)
    for (const seat of [0, 1]) {
      expect(viewFor(agreed, seat).challenge).toMatchObject({ agreed: [true, true], allAgreed: true })
    }
  })

  test('plain Friendly: no description, nothing to agree', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann'], 2)
    expect(viewFor(room, 0).challenge).toEqual({
      mode: 'friendly',
      description: null,
      agreed: [true],
      allAgreed: true,
      outcome: null,
    })
  })

  test('the outcome shows to both seats when finished, and when ended', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx), 1)))
    for (const seat of [0, 1]) {
      const view = viewFor(done, seat)
      expect(view.challenge?.outcome).toEqual({ result: 'decided', winner: 0, loser: 1 })
      expect(view.challenge?.mode).toBe('friendly-bet')
      expect(view.challenge?.description).toBe(BEER)
    }
    const room = start(fx, agree(betLobby(fx), 1))
    const dropped = ok(setConnected(room, 1, false, NOW + 30)).room
    const ended = ok(endAbandoned(dropped, 0, NOW + 30 + END_GAME_AFTER_MS)).room
    for (const seat of [0, 1]) {
      expect(viewFor(ended, seat).challenge?.outcome).toEqual({ result: 'no_winner', winner: null, loser: null })
    }
  })

  test('the challenge block is exactly the documented fields and is the same for every seat', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx, true), 1)))
    const [a, b] = [viewFor(done, 0), viewFor(done, 1)]
    expect(a.challenge).toEqual(b.challenge)
    expect(Object.keys(a.challenge as object).sort()).toEqual(['agreed', 'allAgreed', 'description', 'mode', 'outcome'])
    expect(Object.keys(a.challenge?.outcome as object).sort()).toEqual(['loser', 'result', 'winner'])
  })

  test('nothing hidden: no token, user id or agreement time leaks through the challenge', () => {
    const fx = fixture()
    const room = start(fx, agree(betLobby(fx, true), 1, NOW + 777_777))
    const json = JSON.stringify(viewFor(room, 0))
    for (const player of room.players) {
      expect(json).not.toContain(player.token)
      expect(json).not.toContain(player.userId as string)
    }
    expect(json).not.toContain('777777')
    expect(json).not.toContain('agreedAt')
    expect(json).not.toContain('startedAt')
    const finished = viewFor(decided(fx, room), 1)
    expect(JSON.parse(JSON.stringify(finished))).toEqual(finished)
  })
})

describe('protocol: challenge and agree', () => {
  const parse = (value: unknown) => parseClientMessage(JSON.stringify(value))

  test('challenge message: golden JSON and round trip', () => {
    const message = { type: 'challenge', challenge: { mode: 'friendly-bet', description: BEER } } as const
    expect(serialize(message)).toBe(`{"type":"challenge","challenge":{"mode":"friendly-bet","description":"${BEER}"}}`)
    expect(parse(message)).toEqual({ ok: true, message })
    const friendly = { type: 'challenge', challenge: { mode: 'friendly' } } as const
    expect(serialize(friendly)).toBe('{"type":"challenge","challenge":{"mode":"friendly"}}')
    expect(parse(friendly)).toEqual({ ok: true, message: friendly })
  })

  test('challenge message: unknown keys are dropped, the raw text is left for the command to clean', () => {
    expect(
      parse({ type: 'challenge', extra: 1, challenge: { mode: 'friendly-bet', description: '  hi  ', x: 1 } }),
    ).toEqual({
      ok: true,
      message: { type: 'challenge', challenge: { mode: 'friendly-bet', description: '  hi  ' } },
    })
  })

  test.each([
    ['no challenge', { type: 'challenge' }],
    ['a string challenge', { type: 'challenge', challenge: 'friendly' }],
    ['an array challenge', { type: 'challenge', challenge: [] }],
    ['an unknown mode', { type: 'challenge', challenge: { mode: 'wager' } }],
    ['a numeric description', { type: 'challenge', challenge: { mode: 'friendly-bet', description: 5 } }],
    ['a huge description', { type: 'challenge', challenge: { mode: 'friendly-bet', description: 'a'.repeat(401) } }],
  ])('challenge message refused: %s', (_name, value) => {
    const result = parse(value)
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.error.code).toBe('invalid-message')
  })

  test('agree message: golden JSON; ageAffirmed must be exactly true', () => {
    const message = { type: 'agree', ageAffirmed: true } as const
    expect(serialize(message)).toBe('{"type":"agree","ageAffirmed":true}')
    expect(parse(message)).toEqual({ ok: true, message })
    const missing = [
      { type: 'agree' },
      { type: 'agree', ageAffirmed: false },
      { type: 'agree', ageAffirmed: 'true' },
      { type: 'agree', ageAffirmed: 1 },
    ]
    for (const value of missing) {
      const result = parse(value)
      expect(result.ok).toBe(false)
      expect(result.ok ? '' : result.error.code).toBe('challenge-invalid')
    }
  })

  test('the new error codes cross the wire', () => {
    expect(serialize({ type: 'error', code: 'challenge-not-agreed', message: 'm' })).toBe(
      '{"type":"error","code":"challenge-not-agreed","message":"m"}',
    )
    const view: RoomView = viewFor(betLobby(fixture()), 0)
    expect(JSON.parse(serialize({ type: 'view', view }))).toEqual({ type: 'view', view })
  })
})

describe('buildMatchRecord', () => {
  test('a decided Friendly Bet validates against the A0 validator and carries the agreement', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx, true), 1, NOW + 10)))
    const record = buildMatchRecord(done, 'completed')
    expect(record).not.toBeNull()
    expect(parseMatchRecordInput(record)).toEqual({ ok: true, value: record as never })
    expect(record).toMatchObject({
      roomKey: done.id,
      venue: 'beer-house',
      table: 'T07',
      packId: 'lexcraft',
      rewardMode: 'friendly-bet',
      rewardText: BEER,
      agreedAt: NOW + 10,
      reason: 'completed',
      startedAt: NOW + 20,
      finishedAt: NOW + 50,
    })
    expect(record?.players.map((p) => [p.seat, p.nickname, p.userId, p.result])).toEqual([
      [0, 'Ann', 'user_0', 'win'],
      [1, 'Binh', 'user_1', 'loss'],
    ])
    expect(record?.players.map((p) => p.score)).toEqual(done.outcome?.scores as number[])
  })

  test('a tie records tie for the top scorers', () => {
    const fx = fixture()
    const record = buildMatchRecord(tied(fx, start(fx, agree(betLobby(fx), 1))), 'completed')
    expect(record?.players.map((p) => p.result)).toEqual(['tie', 'tie'])
    expect(parseMatchRecordInput(record).ok).toBe(true)
  })

  test('a tie among three leaves the third seat as a loss', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann', 'Binh', 'Cu'])
    // A finished room whose engine said seats 0 and 2 share the top score.
    const done: Room = {
      ...room,
      status: 'finished',
      startedAt: NOW + 1,
      endedAt: NOW + 9,
      outcome: { reason: 'completed', result: 'tie', winner: null, loser: null, scores: [8, 3, 8], winners: [0, 2] },
    }
    const record = buildMatchRecord(done, 'completed')
    expect(record?.players.map((p) => p.result)).toEqual(['tie', 'loss', 'tie'])
    expect(record?.rewardMode).toBe('friendly')
    expect(record?.rewardText).toBeNull()
    expect(record?.agreedAt).toBeNull()
    expect(parseMatchRecordInput(record).ok).toBe(true)
  })

  test('End game and expiry record none for every seat, with the scores at that moment', () => {
    const fx = fixture()
    const base = start(fx, agree(betLobby(fx, true), 1))
    const played = ok(submitMove(base, 0, opening(base, 0), { now: NOW + 30, engine: fx.engine })).room
    const dropped = ok(setConnected(played, 1, false, NOW + 40)).room
    const ended = ok(endAbandoned(dropped, 0, NOW + 40 + END_GAME_AFTER_MS)).room
    const endedRecord = buildMatchRecord(ended, 'ended')
    expect(endedRecord?.reason).toBe('ended')
    expect(endedRecord?.players.map((p) => p.result)).toEqual(['none', 'none'])
    expect(endedRecord?.players[0]?.score).toBe(played.game?.players[0]?.score as number)
    expect(endedRecord?.finishedAt).toBe(NOW + 40 + END_GAME_AFTER_MS)
    expect(parseMatchRecordInput(endedRecord).ok).toBe(true)

    let live = base
    for (const seat of [0, 1]) live = ok(setConnected(live, seat, false, NOW + 30)).room
    const expired = expireRooms([live], NOW + 30 + PLAYING_ABANDONED_MS).closed[0] as Room
    const expiredRecord = buildMatchRecord(expired, 'expired')
    expect(expiredRecord?.reason).toBe('expired')
    expect(expiredRecord?.players.map((p) => p.result)).toEqual(['none', 'none'])
    expect(parseMatchRecordInput(expiredRecord).ok).toBe(true)
  })

  test('plain Friendly records no reward text and no agreement time', () => {
    const fx = fixture()
    const room = plainRoom(fx, ['Ann', 'Binh'])
    const record = buildMatchRecord(decided(fx, start(fx, room)), 'completed')
    expect(record).toMatchObject({ rewardMode: 'friendly', rewardText: null, agreedAt: null })
    expect(parseMatchRecordInput(record).ok).toBe(true)
  })

  test('idempotent: the same room gives the same record, byte for byte, and building changes nothing', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx, true), 1)))
    const snapshot = JSON.stringify(done)
    const first = buildMatchRecord(done, 'completed')
    const second = buildMatchRecord(done, 'completed')
    expect(second).toEqual(first)
    expect(serializeMatchRecordInput(first as never)).toBe(serializeMatchRecordInput(second as never))
    expect(JSON.stringify(done)).toBe(snapshot)
    // A socket closing after the game does not move the record.
    const later = ok(setConnected(done, 1, false, NOW + 999)).room
    expect(buildMatchRecord(later, 'completed')).toEqual(first)
    expect(first?.roomKey).toBe(done.id)
  })

  test('null unless the room really ended that way', () => {
    const fx = fixture()
    const lobbyRoom = betLobby(fx)
    expect(buildMatchRecord(lobbyRoom, 'completed')).toBeNull()
    expect(buildMatchRecord(lobbyRoom, 'ended')).toBeNull()
    const playing = start(fx, agree(lobbyRoom, 1))
    for (const reason of ['completed', 'ended', 'expired'] as const) expect(buildMatchRecord(playing, reason)).toBeNull()
    const done = decided(fx, playing)
    expect(buildMatchRecord(done, 'ended')).toBeNull()
    expect(buildMatchRecord(done, 'expired')).toBeNull()
    expect(buildMatchRecord(ok(leaveRoom(lobbyRoom, 0, NOW)).room, 'expired')).toBeNull()
    const idle = expireRooms([lobbyRoom], NOW + 31 * MIN).closed[0] as Room
    expect(buildMatchRecord(idle, 'expired')).toBeNull()
  })

  test('a user id on two seats is posted once: the second seat goes out as a guest', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx, true), 1)))
    const doubled: Room = { ...done, players: done.players.map((p) => ({ ...p, userId: 'user_0' })) }
    const record = buildMatchRecord(doubled, 'completed')
    expect(record?.players.map((p) => p.userId)).toEqual(['user_0', null])
  })

  test('guests are recorded with a null user id and no token appears in the body', () => {
    const fx = fixture()
    const done = decided(fx, start(fx, agree(betLobby(fx), 1)))
    const record = buildMatchRecord(done, 'completed')
    expect(record?.players.map((p) => p.userId)).toEqual([null, null])
    const json = serializeMatchRecordInput(record as never)
    for (const player of done.players) expect(json).not.toContain(player.token)
  })
})
