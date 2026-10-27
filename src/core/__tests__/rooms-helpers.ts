import {
  createRoom,
  createSeededRandom,
  createStubRoomEngine,
  joinRoom,
  startRoom,
  type Random,
  type Room,
  type RoomEngine,
  type RoomError,
  type RoomMove,
} from '@/core'

export const NOW = 1_700_000_000_000
export const MIN = 60_000

/** Unwraps an ok result; fails the test loudly otherwise. */
export function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

export function err(result: { ok: boolean; error?: RoomError }): RoomError {
  if (result.ok || !result.error) throw new Error('expected an error result')
  return result.error
}

export interface Fixture {
  readonly random: Random
  readonly engine: RoomEngine
}

export function fixture(seed = 1): Fixture {
  return { random: createSeededRandom(seed), engine: createStubRoomEngine({ random: createSeededRandom(seed + 100) }) }
}

/** An empty lobby. */
export function emptyLobby(
  fx: Fixture,
  config: { maxPlayers?: number; languages?: string[] } = {},
  now = NOW,
): Room {
  return ok(createRoom({ venue: 'beer-house', table: 'T07', config }, { now, random: fx.random, rooms: [] })).room
}

/** A lobby with the given nicknames seated in order (host first). */
export function lobby(fx: Fixture, names: string[] = ['Ann', 'Binh'], maxPlayers = 2, now = NOW): Room {
  let room = emptyLobby(fx, { maxPlayers }, now)
  for (const nickname of names) {
    room = ok(joinRoom(room, { nickname }, { now, random: fx.random })).room
  }
  return room
}

export function playing(fx: Fixture, names: string[] = ['Ann', 'Binh'], maxPlayers = names.length, now = NOW): Room {
  return ok(startRoom(lobby(fx, names, maxPlayers, now), 0, { now, engine: fx.engine })).room
}

/** A legal opening move for the seat to play: its first two rack letters across the start cell. */
export function opening(room: Room, seat: number): RoomMove {
  const rack = room.game?.racks[seat] ?? []
  return {
    type: 'place',
    base: room.version,
    placements: [
      { x: 7, y: 7, letter: rack[0] as string },
      { x: 8, y: 7, letter: rack[1] as string },
    ],
  }
}
