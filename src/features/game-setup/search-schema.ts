import { z } from 'zod'
import { DEFAULT_PACK_ID, MAX_PACK_SHARE_PAYLOAD_LENGTH, PACK_IDS } from '@/core'

/**
 * /new-game search params. Without `mode` the page is a Lexcraft game, so the
 * old links (`/new-game`, `/new-game?board=...` from the board editor) behave as before.
 */
export const newGameSearchSchema = z.object({
  /** Preselected mode (rule pack id); an unknown id is rejected like on /play. */
  mode: z.enum(PACK_IDS).default(DEFAULT_PACK_ID),
  /** Preselected board preset or sample puzzle id of the mode; ignored when the mode has no such preset. */
  puzzle: z.string().max(64).optional(),
  /** A custom board (from the board editor) as a share payload; replaces the size picker. */
  board: z.string().max(MAX_PACK_SHARE_PAYLOAD_LENGTH).optional(),
})

export type NewGameSearch = z.infer<typeof newGameSearchSchema>
