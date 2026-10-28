import { parseMatchRecordInput, type MatchPlayerInput, type MatchReason, type MatchRecordInput } from '../account/match-record'
import { lastAgreedAt } from './challenge'
import type { Room } from './types'

/**
 * The record the rooms server posts to the account service when a started room
 * ends (plan 3.3). Pure and deterministic: the same room and reason always
 * give the same record, keyed by the room id, so a retry never duplicates.
 * It describes what happened; nothing in it feeds back into a game.
 */

function resultOf(room: Room, seat: number): MatchPlayerInput['result'] {
  const outcome = room.outcome
  if (outcome === null || outcome.reason !== 'completed') return 'none'
  if (outcome.result === 'decided') return outcome.winner === seat ? 'win' : 'loss'
  if (outcome.result === 'tie') return outcome.winners.includes(seat) ? 'tie' : 'loss'
  return 'none'
}

/**
 * `reason` must be how this room really ended: `completed` for a finished room,
 * `ended` for a Q3 End game, `expired` for the sweep. Returns `null` when it
 * is not (a lobby that never started, a different reason, a game still being
 * played) and when the result would not pass `parseMatchRecordInput`, so the
 * caller never posts a record the account service would refuse. A user id that
 * appears on two seats is kept on the first seat only (the second is posted as a guest).
 */
export function buildMatchRecord(room: Room, reason: MatchReason): MatchRecordInput | null {
  const { outcome, startedAt, endedAt } = room
  if (outcome === null || startedAt === null || endedAt === null || outcome.reason !== reason) return null
  if (room.status !== (reason === 'completed' ? 'finished' : 'closed')) return null

  const seen = new Set<string>()
  const players = room.players.map((player): MatchPlayerInput => {
    const userId = player.userId !== null && !seen.has(player.userId) ? player.userId : null
    if (userId !== null) seen.add(userId)
    return {
      seat: player.seat,
      nickname: player.nickname,
      userId,
      score: outcome.scores[player.seat] ?? 0,
      result: resultOf(room, player.seat),
    }
  })

  const bet = room.challenge.mode === 'friendly-bet'
  const parsed = parseMatchRecordInput({
    roomKey: room.id,
    venue: room.venue,
    table: room.table,
    packId: room.pack,
    rewardMode: room.challenge.mode,
    rewardText: room.challenge.mode === 'friendly-bet' ? room.challenge.description : null,
    agreedAt: bet ? (lastAgreedAt(room) ?? startedAt) : null,
    reason,
    startedAt,
    finishedAt: endedAt,
    players,
  })
  return parsed.ok ? parsed.value : null
}
