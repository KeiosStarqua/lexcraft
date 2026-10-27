import type { ClientMessage } from '@/core'
import { currentRack, toPlacements, type PlaySession } from '@/features/play/session'

/**
 * Online, `play`, `exchange` and `pass` are not reducer cases: they become
 * messages (plan section 7). This maps the staged turn to the message, with the
 * same plain-language checks the local reducer makes first; the server's
 * `error` stays the authority on everything else (words, placement, turn).
 */

export type CommitKind = 'play' | 'exchange' | 'pass'

export type Commit =
  | { readonly ok: true; readonly message: ClientMessage }
  | { readonly ok: false; readonly error: string }

export function toCommit(session: PlaySession, kind: CommitKind, base: number): Commit {
  const { draft } = session
  switch (kind) {
    case 'play':
      if (draft.pending.length === 0) {
        return { ok: false, error: 'Place at least one letter on the board first.' }
      }
      return { ok: true, message: { type: 'place', placements: toPlacements(draft), base } }
    case 'exchange': {
      if (draft.pending.length > 0) {
        return { ok: false, error: 'Recall the letters on the board before exchanging.' }
      }
      const rack = currentRack(session.game)
      const letters = draft.selected.flatMap((slot) => (rack[slot] === undefined ? [] : [rack[slot]]))
      if (letters.length === 0) {
        return { ok: false, error: 'Select the rack letters you want to exchange.' }
      }
      return { ok: true, message: { type: 'exchange', letters, base } }
    }
    case 'pass':
      return { ok: true, message: { type: 'pass', base } }
  }
}
