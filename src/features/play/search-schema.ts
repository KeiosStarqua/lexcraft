import { z } from 'zod'
import {
  DEFAULT_BOARD_HEIGHT,
  DEFAULT_BOARD_WIDTH,
  DEFAULT_LANGUAGE,
  DEFAULT_PACK_ID,
  defaultPlayerName,
  MAX_BOARD_SIZE,
  MAX_PACK_SHARE_PAYLOAD_LENGTH,
  MAX_PLAYERS,
  MIN_BOARD_SIZE,
  PACK_IDS,
} from '@/core'

/** Game setup carried in the URL of /play so a reload keeps the same game. */
export const playSearchSchema = z.object({
  /** The rule pack (mode). Defaults to Lexcraft, so every link made before modes existed keeps working. */
  mode: z.enum(PACK_IDS).default(DEFAULT_PACK_ID),
  /** A built-in sample puzzle id (Crossword). Ignored by the other packs. */
  puzzle: z.string().max(64).optional(),
  names: z
    .array(z.string())
    .min(1)
    .max(MAX_PLAYERS)
    .default([defaultPlayerName(0)]),
  languages: z.array(z.string()).min(1).default([DEFAULT_LANGUAGE]),
  width: z.number().int().min(MIN_BOARD_SIZE).max(MAX_BOARD_SIZE).default(DEFAULT_BOARD_WIDTH),
  height: z.number().int().min(MIN_BOARD_SIZE).max(MAX_BOARD_SIZE).default(DEFAULT_BOARD_HEIGHT),
  /**
   * A custom board as a share payload (`encodeBoardShare`, at most about 320
   * characters). When present it replaces the default board; `width` and
   * `height` are then ignored.
   */
  board: z.string().max(MAX_PACK_SHARE_PAYLOAD_LENGTH).optional(),
})

export type PlaySearch = z.infer<typeof playSearchSchema>
