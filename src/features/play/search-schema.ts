import { z } from 'zod'
import {
  DEFAULT_BOARD_HEIGHT,
  DEFAULT_BOARD_WIDTH,
  DEFAULT_LANGUAGE,
  defaultPlayerName,
  MAX_BOARD_SIZE,
  MAX_PLAYERS,
  MAX_SHARE_PAYLOAD_LENGTH,
  MIN_BOARD_SIZE,
} from '@/core'

/** Game setup carried in the URL of /play so a reload keeps the same game. */
export const playSearchSchema = z.object({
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
  board: z.string().max(MAX_SHARE_PAYLOAD_LENGTH).optional(),
})

export type PlaySearch = z.infer<typeof playSearchSchema>
