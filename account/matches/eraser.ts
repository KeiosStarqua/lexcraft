import type { UserEraser } from '../erase'
import { createMatchStore } from './store'

/**
 * Account deletion (plan Q15): the match rows stay as a record of what was
 * played, but lose the user link and show "Đã xoá" as the nickname. Idempotent.
 */
export const matchesEraser: UserEraser = {
  name: 'matches',
  run(userId, { db, now }) {
    createMatchStore(db, now).anonymise(userId)
  },
}
