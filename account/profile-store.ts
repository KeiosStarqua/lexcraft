import type { Database } from 'bun:sqlite'
import { initialNickname, isAvatarId, type Profile, type ProfileUpdate } from '@/core'

/** Reads and writes the `profile` table (plan 3.4). All SQL for it lives here. */
export interface ProfileStore {
  get(userId: string): Profile | null
  /** Returns the profile, creating it with the first-sign-in nickname when missing. */
  ensure(userId: string, givenName: string | null): Profile
  update(userId: string, update: ProfileUpdate): Profile | null
}

interface Row {
  user_id: string
  nickname: string
  avatar_id: string | null
  age_affirmed_at: number | null
  updated_at: number
}

const toProfile = (row: Row): Profile => ({
  userId: row.user_id,
  nickname: row.nickname,
  avatarId: row.avatar_id !== null && isAvatarId(row.avatar_id) ? row.avatar_id : null,
  ageAffirmedAt: row.age_affirmed_at,
  updatedAt: row.updated_at,
})

export function createProfileStore(db: Database, now: () => number): ProfileStore {
  const select = (userId: string): Profile | null => {
    const row = db.query<Row, [string]>('SELECT * FROM profile WHERE user_id = ?').get(userId)
    return row ? toProfile(row) : null
  }
  return {
    get: select,
    ensure(userId, givenName) {
      db.query('INSERT OR IGNORE INTO profile (user_id, nickname, avatar_id, age_affirmed_at, updated_at) VALUES (?, ?, NULL, NULL, ?)').run(
        userId,
        initialNickname(givenName),
        now(),
      )
      return select(userId) as Profile
    },
    update(userId, update) {
      const current = select(userId)
      if (!current) return null
      const nickname = update.nickname ?? current.nickname
      const affirmed = update.ageAffirmed ? (current.ageAffirmedAt ?? now()) : current.ageAffirmedAt
      db.query('UPDATE profile SET nickname = ?, age_affirmed_at = ?, updated_at = ? WHERE user_id = ?').run(
        nickname,
        affirmed,
        now(),
        userId,
      )
      return select(userId)
    },
  }
}
