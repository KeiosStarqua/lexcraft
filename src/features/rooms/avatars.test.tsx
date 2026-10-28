import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  createAvatarId,
  createRoom,
  createSeededRandom,
  createStubRoomEngine,
  joinRoom,
  startRoom,
  viewFor,
  type AvatarId,
  type Room,
} from '@/core'
import { LobbySeats } from './lobby-seats'
import { tableAvatars, toTableGame } from './viewer-session'

const NOW = 1_700_000_000_000
const random = createSeededRandom(11)
const engine = createStubRoomEngine({ random: createSeededRandom(12) })
const avatar = createAvatarId(new Uint8Array(16).fill(7))

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok: ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

/** Ann (seat 0) has an avatar, Binh (seat 1) does not. */
function room(withAvatar: AvatarId | null): Room {
  let next = ok(createRoom({ venue: 'beer-house', table: 'T07' }, { now: NOW, random, rooms: [] })).room
  next = ok(joinRoom(next, { nickname: 'Ann Lee', avatar: withAvatar }, { now: NOW, random })).room
  return ok(joinRoom(next, { nickname: 'Binh' }, { now: NOW, random })).room
}

describe('LobbySeats', () => {
  test('a room with one avatar and one without renders both seats', () => {
    const html = renderToStaticMarkup(<LobbySeats view={viewFor(room(avatar), 1)} />)
    expect(html.match(/<img/g)).toHaveLength(1)
    expect(html).toContain(`/api/account/avatar/${avatar}.webp`)
    expect(html).toContain('>B<')
    expect(html).toContain('Ann Lee')
    expect(html).toContain('Binh')
    expect(html).toContain('(you)')
    expect(html).toContain('Host')
  })
  test('nobody has an avatar: initials only, no image request', () => {
    const html = renderToStaticMarkup(<LobbySeats view={viewFor(room(null), 0)} />)
    expect(html).not.toContain('<img')
    expect(html).toContain('>AL<')
    expect(html).toContain('>B<')
  })
  test('avatars are fixed 1:1, lazy and decorative, so a late image cannot move the row', () => {
    const html = renderToStaticMarkup(<LobbySeats view={viewFor(room(avatar), 0)} />)
    expect(html).toContain('width:32px;height:32px')
    expect(html).toContain('aspect-square')
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('width="32"')
    expect(html).toContain('height="32"')
    expect(html).toContain('min-h-11')
  })
  test('long nicknames truncate instead of overflowing a 390 px row', () => {
    let next = ok(createRoom({}, { now: NOW, random, rooms: [] })).room
    next = ok(joinRoom(next, { nickname: 'A very long nickname indeed', avatar }, { now: NOW, random })).room
    const html = renderToStaticMarkup(<LobbySeats view={viewFor(next, 0)} />)
    expect(html).toContain('min-w-0 flex-1 truncate')
    expect(html).toContain('shrink-0')
    expect(html).toContain('Waiting for a player')
  })
  test('the empty seat of a half-full room shows no avatar', () => {
    const lonely = ok(joinRoom(ok(createRoom({}, { now: NOW, random, rooms: [] })).room, { nickname: 'Solo' }, { now: NOW, random })).room
    const html = renderToStaticMarkup(<LobbySeats view={viewFor(lonely, 0)} />)
    expect(html.match(/aspect-square/g)).toHaveLength(1)
  })
})

describe('tableAvatars', () => {
  test('follows the order of the table game players, whichever seat is the viewer', () => {
    let started = room(avatar)
    started = ok(startRoom(started, 0, { now: NOW, engine })).room
    for (const seat of [0, 1]) {
      const view = viewFor(started, seat)
      const game = toTableGame(view)
      expect(game?.players.map((player) => player.name)).toEqual(['Ann Lee', 'Binh'])
      expect(tableAvatars(view)).toEqual([avatar, null])
    }
  })
  test('never carries anything but the public avatar id', () => {
    const view = viewFor(room(avatar), 0)
    expect(JSON.stringify(tableAvatars(view))).toBe(JSON.stringify([avatar, null]))
  })
})
