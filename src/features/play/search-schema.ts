import { z } from 'zod'
import {
  DEFAULT_BOARD_HEIGHT,
  DEFAULT_BOARD_WIDTH,
  DEFAULT_LANGUAGE,
  defaultPlayerName,
  MAX_BOARD_SIZE,
  MAX_PLAYERS,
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
})

export type PlaySearch = z.infer<typeof playSearchSchema>
