import type { Database } from 'bun:sqlite'
import { isAvatarId, type AvatarId } from '@/core'

/**
 * All SQL of the `avatar` and `avatar_usage` tables (plan 3.4). The one
 * statement outside them is `attach`, which also sets `profile.avatar_id`
 * inside the same transaction.
 */

export type AvatarStatus = 'pending' | 'ready' | 'failed'

export interface AvatarRow {
  readonly id: AvatarId
  readonly ownerUserId: string | null
  readonly style: string
  readonly status: AvatarStatus
  readonly createdAt: number
  readonly mime: string | null
  readonly deleteKeyHash: string | null
  readonly quotaDay: string | null
  readonly quotaKey: string | null
}

interface Row {
  id: string
  owner_user_id: string | null
  style: string
  status: AvatarStatus
  created_at: number
  mime: string | null
  delete_key_hash: string | null
  quota_day: string | null
  quota_key: string | null
}

const toRow = (row: Row): AvatarRow => ({
  id: row.id as AvatarId,
  ownerUserId: row.owner_user_id,
  style: row.style,
  status: row.status,
  createdAt: row.created_at,
  mime: row.mime,
  deleteKeyHash: row.delete_key_hash,
  quotaDay: row.quota_day,
  quotaKey: row.quota_key,
})

const META = 'id, owner_user_id, style, status, created_at, mime, delete_key_hash, quota_day, quota_key'

export interface NewPending {
  readonly id: AvatarId
  readonly ownerUserId: string | null
  readonly style: string
  readonly consentVersion: string
  readonly createdAt: number
  readonly deleteKeyHash: string | null
  readonly quotaDay: string
  readonly quotaKey: string
}

export interface AvatarImage {
  readonly mime: string
  readonly bytes: Uint8Array
}

export interface AvatarStore {
  get(id: string): AvatarRow | null
  image(id: string): AvatarImage | null
  insertPending(row: NewPending): void
  /** `false` when the row is gone (deleted or erased while the job ran). */
  markReady(id: AvatarId, image: AvatarImage): boolean
  /** Fails a pending row and returns the quota slot it held, or `null`. */
  markFailed(id: AvatarId): { day: string; key: string } | null
  /** Inserts a ready, ownerless stock avatar unless it is already there. */
  upsertStock(id: AvatarId, style: string, image: AvatarImage, now: number): void
  stockIds(): AvatarId[]
  /** Removes the row and clears `profile.avatar_id` where it pointed here. */
  remove(id: AvatarId): boolean
  /** Sets `profile.avatar_id` (and takes ownership of a guest avatar, dropping its delete key). */
  attach(userId: string, id: AvatarId, now: number): void
  clearProfileAvatar(userId: string, now: number): void
  removeByOwner(userId: string): number
  /** Pending rows created before `before`, with the quota slot they hold. */
  pendingBefore(before: number): { id: AvatarId; day: string | null; key: string | null }[]
  deleteFailedBefore(before: number): number
  // --- usage counters
  usage(day: string, keyHash: string): number
  addUsage(day: string, keyHash: string, delta: number): void
  pruneUsageBefore(day: string): number
}

export function createAvatarStore(db: Database): AvatarStore {
  const one = (id: string): AvatarRow | null => {
    const row = db.query<Row, [string]>(`SELECT ${META} FROM avatar WHERE id = ?`).get(id)
    return row ? toRow(row) : null
  }
  return {
    get: one,
    image(id) {
      const row = db
        .query<{ mime: string | null; bytes: Uint8Array | null }, [string]>("SELECT mime, bytes FROM avatar WHERE id = ? AND status = 'ready'")
        .get(id)
      return row && row.mime !== null && row.bytes !== null ? { mime: row.mime, bytes: row.bytes } : null
    },
    insertPending(r) {
      db.query(
        `INSERT INTO avatar (id, owner_user_id, style, status, consent_version, consent_at, created_at, delete_key_hash, quota_day, quota_key)
         VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
      ).run(r.id, r.ownerUserId, r.style, r.consentVersion, r.createdAt, r.createdAt, r.deleteKeyHash, r.quotaDay, r.quotaKey)
    },
    markReady(id, image) {
      const result = db
        .query("UPDATE avatar SET status = 'ready', mime = ?, bytes = ?, quota_day = NULL, quota_key = NULL WHERE id = ? AND status = 'pending'")
        .run(image.mime, image.bytes, id)
      return result.changes > 0
    },
    markFailed(id) {
      const row = db.query<{ quota_day: string | null; quota_key: string | null }, [string]>("SELECT quota_day, quota_key FROM avatar WHERE id = ? AND status = 'pending'").get(id)
      if (!row) return null
      db.query("UPDATE avatar SET status = 'failed', quota_day = NULL, quota_key = NULL WHERE id = ?").run(id)
      return row.quota_day !== null && row.quota_key !== null ? { day: row.quota_day, key: row.quota_key } : null
    },
    upsertStock(id, style, image, now) {
      db.query(
        `INSERT OR IGNORE INTO avatar (id, owner_user_id, style, status, created_at, mime, bytes)
         VALUES (?, NULL, ?, 'ready', ?, ?, ?)`,
      ).run(id, style, now, image.mime, image.bytes)
    },
    stockIds() {
      return db
        .query<{ id: string }, [string]>("SELECT id FROM avatar WHERE style = ? AND status = 'ready' ORDER BY rowid")
        .all('stock')
        .map((row) => row.id)
        .filter(isAvatarId)
    },
    remove(id) {
      return db.transaction(() => {
        db.query('UPDATE profile SET avatar_id = NULL WHERE avatar_id = ?').run(id)
        return db.query('DELETE FROM avatar WHERE id = ?').run(id).changes > 0
      })()
    },
    attach(userId, id, now) {
      db.transaction(() => {
        // A guest avatar becomes the user's: the session now proves ownership and the old key stops working.
        db.query("UPDATE avatar SET owner_user_id = ?, delete_key_hash = NULL WHERE id = ? AND owner_user_id IS NULL AND style <> 'stock'").run(userId, id)
        db.query('UPDATE profile SET avatar_id = ?, updated_at = ? WHERE user_id = ?').run(id, now, userId)
      })()
    },
    clearProfileAvatar(userId, now) {
      db.query('UPDATE profile SET avatar_id = NULL, updated_at = ? WHERE user_id = ?').run(now, userId)
    },
    removeByOwner(userId) {
      return db.transaction(() => {
        db.query('UPDATE profile SET avatar_id = NULL WHERE user_id = ?').run(userId)
        return db.query('DELETE FROM avatar WHERE owner_user_id = ?').run(userId).changes
      })()
    },
    pendingBefore(before) {
      return db
        .query<{ id: string; quota_day: string | null; quota_key: string | null }, [number]>(
          "SELECT id, quota_day, quota_key FROM avatar WHERE status = 'pending' AND created_at < ?",
        )
        .all(before)
        .map((row) => ({ id: row.id as AvatarId, day: row.quota_day, key: row.quota_key }))
    },
    deleteFailedBefore(before) {
      return db.query("DELETE FROM avatar WHERE status = 'failed' AND created_at < ?").run(before).changes
    },
    usage(day, keyHash) {
      return db.query<{ count: number }, [string, string]>('SELECT count FROM avatar_usage WHERE day = ? AND key_hash = ?').get(day, keyHash)?.count ?? 0
    },
    addUsage(day, keyHash, delta) {
      db.query(
        `INSERT INTO avatar_usage (day, key_hash, count) VALUES (?, ?, MAX(?, 0))
         ON CONFLICT (day, key_hash) DO UPDATE SET count = MAX(count + ?, 0)`,
      ).run(day, keyHash, delta, delta)
    },
    pruneUsageBefore(day) {
      return db.query('DELETE FROM avatar_usage WHERE day < ?').run(day).changes
    },
  }
}
