import type { Lang } from '@/features/account/lang'

/**
 * The Friendly Bet presets (plan 4.2), in display order with equal prominence. The stored
 * description is the short treat ("một ly bia"), so the result line reads
 * "{loser} mời {winner}: một ly bia" and the history shows the same words. Presets are
 * data; nothing here is a game rule.
 */

export const PRESET_IDS = ['beer', 'soft-drink', 'snack', 'custom'] as const
export type PresetId = (typeof PRESET_IDS)[number]

export interface PresetOption {
  readonly id: PresetId
  /** Button text, a full sentence. */
  readonly label: string
  /** What is stored and shown in the result; `null` for the free-text entry. */
  readonly description: string | null
}

const TEXT: Record<Lang, Record<PresetId, { label: string; description: string | null }>> = {
  vi: {
    beer: { label: 'Người thua mời người thắng một ly bia', description: 'một ly bia' },
    'soft-drink': { label: 'Người thua mời người thắng một ly trà/nước', description: 'một ly trà/nước' },
    snack: { label: 'Người thua mời người thắng một món ăn nhẹ', description: 'một món ăn nhẹ' },
    custom: { label: 'Tự nhập', description: null },
  },
  en: {
    beer: { label: 'Loser treats the winner to a beer', description: 'a beer' },
    'soft-drink': { label: 'Loser treats the winner to a tea or soft drink', description: 'a tea or soft drink' },
    snack: { label: 'Loser treats the winner to a light snack', description: 'a light snack' },
    custom: { label: 'Write your own', description: null },
  },
}

export function presetsFor(lang: Lang): readonly PresetOption[] {
  return PRESET_IDS.map((id) => ({ id, ...TEXT[lang][id] }))
}

export const DEFAULT_PRESET: PresetId = 'beer'
