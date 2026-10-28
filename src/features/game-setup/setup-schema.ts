import { z } from 'zod'
import {
  DEFAULT_BOARD_HEIGHT,
  DEFAULT_BOARD_WIDTH,
  DEFAULT_LANGUAGE,
  DEFAULT_PACK_ID,
  getRulePack,
  MAX_BOARD_SIZE,
  MAX_PLAYERS,
  MIN_BOARD_SIZE,
  PACK_IDS,
  type PackCapabilities,
  type PackId,
} from '@/core'

/**
 * New Game form values. What is valid depends on the chosen mode's
 * `PackCapabilities` (player range, whether the player picks languages, whether
 * the board is a preset), read from the registry, never from a hard-coded list.
 */
export const setupSchema = z
  .object({
    mode: z.enum(PACK_IDS),
    playerCount: z.number().int().min(1).max(MAX_PLAYERS),
    // Always MAX_PLAYERS entries; only the first `playerCount` are used.
    playerNames: z.array(z.string().max(24)).length(MAX_PLAYERS),
    languages: z.array(z.string()),
    width: z.number().int().min(MIN_BOARD_SIZE).max(MAX_BOARD_SIZE),
    height: z.number().int().min(MIN_BOARD_SIZE).max(MAX_BOARD_SIZE),
    /** The chosen board preset / sample puzzle of the mode; `null` = a plain board of `width`×`height`. */
    presetId: z.string().max(64).nullable(),
  })
  .superRefine((values, ctx) => {
    const caps = getRulePack(values.mode).capabilities
    const { min, max } = caps.players
    if (values.playerCount < min || values.playerCount > max) {
      ctx.addIssue({
        code: 'custom',
        path: ['playerCount'],
        message: min === max ? `This mode has ${min} player` : `Choose ${min} to ${max} players`,
      })
    }
    if (caps.languages === 'player-chosen' && values.languages.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['languages'], message: 'Choose at least one language' })
    }
    const known = caps.boardPresets.some((preset) => preset.id === values.presetId)
    if (caps.board === 'preset-only') {
      if (caps.boardPresets.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['presetId'], message: 'No puzzles are available for this mode yet' })
      } else if (!known) {
        ctx.addIssue({ code: 'custom', path: ['presetId'], message: 'Choose a puzzle' })
      }
    } else if (values.presetId !== null && !known) {
      ctx.addIssue({ code: 'custom', path: ['presetId'], message: 'Choose a board layout' })
    }
  })

export type SetupValues = z.infer<typeof setupSchema>

/**
 * The preset a mode starts on: the preselected one when it exists, else the
 * first one. A preset-only mode must have one; an editable mode with presets
 * starts on its own layout; one without presets uses a plain board (`null`).
 */
export function defaultPresetId(caps: PackCapabilities, preselected?: string): string | null {
  const presets = caps.boardPresets
  if (preselected !== undefined && presets.some((preset) => preset.id === preselected)) return preselected
  return presets[0]?.id ?? null
}

/** Moves the form values to `mode`: players clamped to its range, a language kept, its default preset. */
export function applyMode(values: SetupValues, mode: PackId, preselectedPreset?: string): SetupValues {
  const caps = getRulePack(mode).capabilities
  return {
    ...values,
    mode,
    playerCount: Math.min(Math.max(values.playerCount, caps.players.min), caps.players.max),
    languages: values.languages.length > 0 ? values.languages : [DEFAULT_LANGUAGE],
    presetId: defaultPresetId(caps, preselectedPreset),
  }
}

const baseSetupValues: SetupValues = {
  mode: DEFAULT_PACK_ID,
  playerCount: 1,
  playerNames: Array.from({ length: MAX_PLAYERS }, () => ''),
  languages: [DEFAULT_LANGUAGE],
  width: DEFAULT_BOARD_WIDTH,
  height: DEFAULT_BOARD_HEIGHT,
  presetId: null,
}

export function defaultSetupValues(mode: PackId = DEFAULT_PACK_ID, preselectedPreset?: string): SetupValues {
  return applyMode({ ...baseSetupValues, playerNames: [...baseSetupValues.playerNames] }, mode, preselectedPreset)
}
