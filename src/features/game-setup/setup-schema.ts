import { z } from 'zod'
import { DEFAULT_LANGUAGE, MAX_PLAYERS, MIN_PLAYERS } from '@/core'

export const setupSchema = z.object({
  playerCount: z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS),
  // Always MAX_PLAYERS entries; only the first `playerCount` are used.
  playerNames: z.array(z.string().max(24)).length(MAX_PLAYERS),
  languages: z.array(z.string()).min(1, 'Choose at least one language'),
})

export type SetupValues = z.infer<typeof setupSchema>

export const defaultSetupValues: SetupValues = {
  playerCount: 1,
  playerNames: Array.from({ length: MAX_PLAYERS }, () => ''),
  languages: [DEFAULT_LANGUAGE],
}
