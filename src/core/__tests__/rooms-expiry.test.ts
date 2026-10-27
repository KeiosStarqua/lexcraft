import { describe, expect, test } from 'bun:test'
import {
  ENDED_KEEP_MS,
  expireRooms,
  LOBBY_IDLE_MS,
  PLAYING_ABANDONED_MS,
  setConnected,
  submitMove,
  type Room,
} from '@/core'
import { fixture, lobby, NOW, ok, playing } from './rooms-helpers'

const HOUR = 60 * 60_000

describe('expireRooms', () => {
  test('a lobby idle for 30 minutes closes (reason expired), a younger one stays', () => {
    const fx = fixture()
    const room = lobby(fx)
    const young = expireRooms([room], NOW + LOBBY_IDLE_MS - 1)
    expect(young.rooms).toEqual([room])
    expect(young.closed).toEqual([])
    const old = expireRooms([room], NOW + LOBBY_IDLE_MS)
    expect(old.closed).toHaveLength(1)
    expect(old.rooms[0]).toMatchObject({ status: 'closed', closedReason: 'expired', endedAt: NOW + LOBBY_IDLE_MS })
    expect(old.removed).toEqual([])
  })

  test('a lobby change resets the idle clock', () => {
    const fx = fixture()
    const room = ok(setConnected(lobby(fx), 1, false, NOW + 20 * 60_000)).room
    expect(expireRooms([room], NOW + LOBBY_IDLE_MS).closed).toEqual([])
  })

  test('a playing room closes only after nobody has been connected for 2 hours', () => {
    const fx = fixture()
    let room = playing(fx)
    room = ok(setConnected(room, 0, false, NOW + 10)).room
    expect(expireRooms([room], NOW + 5 * HOUR).closed).toEqual([])
    room = ok(setConnected(room, 1, false, NOW + 1000)).room
    expect(expireRooms([room], NOW + 1000 + PLAYING_ABANDONED_MS - 1).closed).toEqual([])
    const swept = expireRooms([room], NOW + 1000 + PLAYING_ABANDONED_MS)
    expect(swept.closed).toHaveLength(1)
    expect(swept.rooms[0]).toMatchObject({ status: 'closed', closedReason: 'expired', game: null })
  })

  test('a connected playing room never expires, however old', () => {
    const fx = fixture()
    expect(expireRooms([playing(fx)], NOW + 48 * HOUR).closed).toEqual([])
  })

  test('finished and closed rooms are removed 10 minutes after they ended', () => {
    const fx = fixture()
    let finished = playing(fx)
    for (let i = 0; i < 2; i += 1) {
      finished = ok(submitMove(finished, i, { type: 'pass', base: finished.version }, { now: NOW + 100, engine: fx.engine })).room
    }
    const closed: Room = { ...lobby(fx), status: 'closed', endedAt: NOW + 100 }
    expect(expireRooms([finished, closed], NOW + 100 + ENDED_KEEP_MS - 1).removed).toEqual([])
    const swept = expireRooms([finished, closed], NOW + 100 + ENDED_KEEP_MS)
    expect(swept.removed).toEqual([finished, closed])
    expect(swept.rooms).toEqual([])
  })

  test('keeps input order and leaves untouched rooms as the same objects', () => {
    const fx = fixture()
    const fresh = lobby(fx)
    const stale = lobby(fx, ['Ann'], 2, NOW - LOBBY_IDLE_MS)
    const swept = expireRooms([fresh, stale], NOW)
    expect(swept.rooms[0]).toBe(fresh)
    expect(swept.rooms[1]?.status).toBe('closed')
  })
})
