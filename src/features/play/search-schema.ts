import { z } from 'zod'
import { DEFAULT_LANGUAGE, defaultPlayerName, MAX_PLAYERS } from '@/core'

/** Game setup carried in the URL of /play so a reload keeps the same game. */
export const playSearchSchema = z.object({
  names: z
    .array(z.string())
    .min(1)
    .max(MAX_PLAYERS)
    .default([defaultPlayerName(0)]),
  languages: z.array(z.string()).min(1).default([DEFAULT_LANGUAGE]),
})

export type PlaySearch = z.infer<typeof playSearchSchema>
