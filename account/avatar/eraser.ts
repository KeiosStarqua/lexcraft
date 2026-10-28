import type { UserEraser } from '../erase'
import { createAvatarStore } from './store'

/**
 * Account deletion (plan Q15): removes every avatar the user owns and clears
 * the profile pointer. Idempotent. Guest avatars (no owner) are not touched.
 * A job still running for this user finds its row gone and stores nothing.
 */
export const avatarEraser: UserEraser = {
  name: 'avatars',
  run(userId, { db }) {
    createAvatarStore(db).removeByOwner(userId)
  },
}
