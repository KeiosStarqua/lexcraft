import type { Database } from 'bun:sqlite'
import type {
  ChallengeMode,
  MatchHistoryEntry,
  MatchHistoryPage,
  MatchReason,
  MatchRecordInput,
  MatchResult,
} from '@/core'

/**
 * All SQL of the match tables (plan unit F2). A record is stored once per
 * `roomKey`; the history is read per user, newest first. Nothing here tracks
 * whether an agreement was kept: it is a record of what was agreed.
 */

/** What replaces the nickname of a deleted account's seats (plan Q15). */
export const DELETED_NICKNAME = 'Đã xoá'

export interface MatchStore {
  /**
   * Idempotent insert. `duplicate` when the room key is already stored (the
   * first write wins). A `userId` with no account row (deleted before a late
   * retry arrived) is stored as an anonymised guest seat.
   */
  record(input: MatchRecordInput): 'created' | 'duplicate'
  /** The user's own matches, newest first. `before` is an exclusive `finishedAt`. */
  history(userId: string, options: { before?: number; limit: number }): MatchHistoryPage
  /** Account deletion: unlink the user's seats and replace the nickname. Idempotent. */
  anonymise(userId: string): number
}

interface RecordRow {
  id: number
  room_key: string
  venue: string
  table_label: string | null
  reward_mode: ChallengeMode
  reward_text: string | null
  reason: MatchReason
  finished_at: number
}

interface PlayerRow {
  match_id: number
  nickname: string
  user_id: string | null
  score: number
  result: MatchResult
}

export function createMatchStore(db: Database, now: () => number): MatchStore {
  const userExists = db.query<{ found: number }, [string]>('SELECT 1 AS found FROM user WHERE id = ?')
  const insertRecord = db.query(
    `INSERT INTO match_record
       (room_key, venue, table_label, pack_id, reward_mode, reward_text, agreed_at, reason, started_at, finished_at, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (room_key) DO NOTHING`,
  )
  const recordId = db.query<{ id: number }, [string]>('SELECT id FROM match_record WHERE room_key = ?')
  const insertPlayer = db.query('INSERT INTO match_player (match_id, seat, nickname, user_id, score, result) VALUES (?, ?, ?, ?, ?, ?)')

  const save = db.transaction((input: MatchRecordInput): 'created' | 'duplicate' => {
    const inserted = insertRecord.run(
      input.roomKey,
      input.venue,
      input.table,
      input.packId,
      input.rewardMode,
      input.rewardText,
      input.agreedAt,
      input.reason,
      input.startedAt,
      input.finishedAt,
      now(),
    )
    if (inserted.changes === 0) return 'duplicate'
    const id = (recordId.get(input.roomKey) as { id: number }).id
    for (const player of input.players) {
      const known = player.userId !== null && userExists.get(player.userId) !== null
      insertPlayer.run(
        id,
        player.seat,
        known || player.userId === null ? player.nickname : DELETED_NICKNAME,
        known ? player.userId : null,
        player.score,
        player.result,
      )
    }
    return 'created'
  })

  const page = db.query<RecordRow, [string, number | null, number | null, number]>(
    `SELECT r.id, r.room_key, r.venue, r.table_label, r.reward_mode, r.reward_text, r.reason, r.finished_at
       FROM match_record r
       JOIN match_player p ON p.match_id = r.id AND p.user_id = ?
      WHERE (? IS NULL OR r.finished_at < ?)
      ORDER BY r.finished_at DESC, r.id DESC
      LIMIT ?`,
  )

  return {
    record: (input) => save(input),

    history(userId, { before, limit }) {
      const rows = page.all(userId, before ?? null, before ?? null, limit + 1)
      const shown = rows.slice(0, limit)
      const seats = new Map<number, PlayerRow[]>()
      if (shown.length > 0) {
        const marks = shown.map(() => '?').join(',')
        const players = db
          .query<PlayerRow & { seat: number }, number[]>(
            `SELECT match_id, seat, nickname, user_id, score, result FROM match_player WHERE match_id IN (${marks}) ORDER BY match_id, seat`,
          )
          .all(...shown.map((row) => row.id))
        for (const player of players) seats.set(player.match_id, [...(seats.get(player.match_id) ?? []), player])
      }
      const matches: MatchHistoryEntry[] = shown.map((row) => ({
        id: row.room_key,
        venue: row.venue,
        table: row.table_label,
        finishedAt: row.finished_at,
        reason: row.reason,
        rewardMode: row.reward_mode,
        rewardText: row.reward_text,
        players: (seats.get(row.id) ?? []).map((player) => ({
          nickname: player.nickname,
          result: player.result,
          score: player.score,
          me: player.user_id === userId,
        })),
      }))
      const last = matches[matches.length - 1]
      return { matches, nextBefore: rows.length > limit && last ? last.finishedAt : null }
    },

    anonymise(userId) {
      return db
        .query('UPDATE match_player SET user_id = NULL, nickname = ? WHERE user_id = ?')
        .run(DELETED_NICKNAME, userId).changes
    },
  }
}
