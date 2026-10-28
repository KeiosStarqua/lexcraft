import type { Database } from 'bun:sqlite'
import { avatarEraser } from './avatar/eraser'
import type { Logger } from './logger'
import { matchesEraser } from './matches'

/**
 * Registry of per-feature user erasers (plan 5.1, Q15). Account deletion
 * runs every eraser BEFORE Better Auth deletes the user, so each can still
 * see `user_id`. An eraser removes or anonymises everything its feature
 * stores for that user and must be idempotent. If one throws, the deletion
 * is aborted (nothing is half-erased silently) and the failure is logged.
 *
 * Each feature unit adds ONE entry to `ERASERS` (F2: matches, V1: avatars).
 */

export interface EraseContext {
  readonly db: Database
  readonly now: () => number
}

export interface UserEraser {
  /** Short stable name for logs. */
  readonly name: string
  run(userId: string, ctx: EraseContext): void | Promise<void>
}

const eraseProfile: UserEraser = {
  name: 'profile',
  run(userId, { db }) {
    db.query('DELETE FROM profile WHERE user_id = ?').run(userId)
  },
}

/** Built-in erasers. Append, do not reorder: later features may depend on earlier ones having run. */
export const ERASERS: readonly UserEraser[] = [eraseProfile, avatarEraser, matchesEraser]

export interface EraseRegistry {
  run(userId: string): Promise<void>
}

export function createEraseRegistry(erasers: readonly UserEraser[], ctx: EraseContext, logger: Logger): EraseRegistry {
  return {
    async run(userId) {
      for (const eraser of erasers) {
        try {
          await eraser.run(userId, ctx)
        } catch (error) {
          logger('account.erase.failed', { eraser: eraser.name, reason: error instanceof Error ? error.name : 'error' })
          throw error
        }
      }
      logger('account.erased', { erasers: erasers.length })
    },
  }
}
