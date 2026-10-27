import { parseBoard, serializeBoard, type Board } from '@/core'

export const DRAFT_STORAGE_KEY = 'lexcraft.editor.draft'

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'setItem'>

/** The board last edited on this device (board JSON v1), or `null` when none or unreadable. */
export function loadDraft(storage: ReadStorage): Board | null {
  try {
    const text = storage.getItem(DRAFT_STORAGE_KEY)
    if (text === null) return null
    const result = parseBoard(text)
    return result.ok ? result.board : null
  } catch {
    return null
  }
}

/** Best effort: storage can be full or blocked (private mode), which must not break editing. */
export function saveDraft(storage: WriteStorage, board: Board): void {
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(serializeBoard(board)))
  } catch {
    // Ignored: the draft is a convenience, not the source of truth.
  }
}

/** `localStorage`, or `null` when unavailable (server, or blocked by the browser: even reading it can throw). */
export function getBrowserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
