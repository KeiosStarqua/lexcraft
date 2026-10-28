import { allAgreed, seatAgreed } from './challenge'
import { MAX_LISTED_ROOMS } from './constants'
import type { Room, RoomListing, RoomView, RoomViewChallenge } from './types'

/** Same for every seat: the proposal, who agreed and how a started game ended. Nothing private. */
function challengeView(room: Room): RoomViewChallenge {
  const { challenge, outcome } = room
  return {
    mode: challenge.mode,
    description: challenge.mode === 'friendly-bet' ? challenge.description : null,
    agreed: room.players.map((player) => seatAgreed(room, player)),
    allAgreed: allAgreed(room),
    outcome: outcome === null ? null : { result: outcome.result, winner: outcome.winner, loser: outcome.loser },
  }
}

/**
 * What a seat may see (plan 4.1). The server never sends the whole `GameState`:
 * opponents' racks, the bag's letters and every token stay server-side. Only
 * this module builds what leaves the server.
 */
export function viewFor(room: Room, seat: number): RoomView {
  const { game } = room
  const showGame = game !== null && (room.status === 'playing' || room.status === 'finished')
  return {
    v: 1,
    code: room.code,
    venue: room.venue,
    table: room.table,
    status: room.status,
    closedReason: room.closedReason,
    version: room.version,
    mySeat: seat,
    host: room.host,
    config: {
      maxPlayers: room.config.maxPlayers,
      languages: [...room.config.languages],
      ...(room.config.boardPayload === undefined ? {} : { boardPayload: room.config.boardPayload }),
    },
    players: room.players.map((player) => ({
      seat: player.seat,
      nickname: player.nickname,
      avatar: player.avatar,
      connected: player.connected,
      disconnectedAt: player.disconnectedAt,
      score: showGame ? (game.players[player.seat]?.score ?? 0) : null,
    })),
    game: showGame
      ? {
          letters: [...game.letters],
          currentPlayerIndex: game.currentPlayerIndex,
          passStreak: game.passStreak,
          bagCount: game.bag.length,
          rackCounts: game.racks.map((rack) => rack.length),
          winners: [...game.winners],
          lastMove: room.lastMove,
        }
      : null,
    myRack: showGame ? [...(game.racks[seat] ?? [])] : [],
    challenge: challengeView(room),
  }
}

/** Public row for the open-room list; `null` unless the room is a lobby with a host and a free seat. */
export function toListing(room: Room): RoomListing | null {
  const host = room.players.find((player) => player.seat === room.host)
  if (room.status !== 'lobby' || !host || room.players.length >= room.config.maxPlayers) return null
  return {
    code: room.code,
    host: host.nickname,
    table: room.table,
    seats: room.players.length,
    maxPlayers: room.config.maxPlayers,
    languages: [...room.config.languages],
    createdAt: room.createdAt,
  }
}

/**
 * `GET /api/rooms?venue=`: lobby rooms of one venue with a free seat, rooms of
 * the guest's own table first, then newest first, at most 20. A venue is
 * required, so there is no global browse.
 */
export function listOpenRooms(
  rooms: Iterable<Room>,
  venue: string,
  options: { readonly table?: string | null; readonly limit?: number } = {},
): RoomListing[] {
  const rows: { listing: RoomListing; sameTable: boolean }[] = []
  for (const room of rooms) {
    if (room.venue !== venue) continue
    const listing = toListing(room)
    if (!listing) continue
    rows.push({ listing, sameTable: options.table != null && room.table === options.table })
  }
  rows.sort(
    (a, b) =>
      Number(b.sameTable) - Number(a.sameTable) ||
      b.listing.createdAt - a.listing.createdAt ||
      a.listing.code.localeCompare(b.listing.code),
  )
  return rows.slice(0, options.limit ?? MAX_LISTED_ROOMS).map((row) => row.listing)
}
