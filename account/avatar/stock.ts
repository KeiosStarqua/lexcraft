import { createAvatarId, type AvatarId } from '@/core'
import { encodeStoredWebp } from './pipeline'
import { renderAvatarPng, type AvatarLook } from './render'

/**
 * Stock avatars: a fixed set in the house look, always available (provider
 * off, quota used up, refused photo). Drawn by code, so there is no art file
 * to ship. Each has a fixed public id derived from its slot, so the same id
 * means the same picture in every deployment and in a guest's `localStorage`.
 * They are public by design: owner `NULL`, no delete key, nobody deletes them.
 */

export const STOCK_LOOKS: readonly AvatarLook[] = [
  { background: '#e8a33d', skin: '#f1c9a5', hair: '#2b1b12', shirt: '#2f6b4f', hairStyle: 'short' },
  { background: '#d98a3a', skin: '#e0a878', hair: '#5a3825', shirt: '#b4552d', hairStyle: 'long' },
  { background: '#c9a35c', skin: '#c68642', hair: '#2b1b12', shirt: '#f3e5c8', hairStyle: 'cap' },
  { background: '#e8a33d', skin: '#8d5524', hair: '#2b1b12', shirt: '#1f4d3a', hairStyle: 'short' },
  { background: '#d98a3a', skin: '#f7d7b9', hair: '#c9a35c', shirt: '#7c4a2d', hairStyle: 'long' },
  { background: '#c9a35c', skin: '#e0a878', hair: '#3b3b3b', shirt: '#2f6b4f', hairStyle: 'bald' },
  { background: '#e8a33d', skin: '#c68642', hair: '#8a5a2b', shirt: '#b4552d', hairStyle: 'cap' },
  { background: '#d98a3a', skin: '#8d5524', hair: '#5a3825', shirt: '#f3e5c8', hairStyle: 'long' },
]

export interface StockAvatar {
  readonly id: AvatarId
  readonly mime: 'image/webp'
  readonly bytes: Uint8Array
}

/** Fixed id of slot `i`: the first 16 bytes of SHA-256("lexcraft-stock-v1-<i>"). */
export async function stockIdFor(slot: number): Promise<AvatarId> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`lexcraft-stock-v1-${slot}`))
  return createAvatarId(new Uint8Array(digest).slice(0, 16))
}

let cache: Promise<readonly StockAvatar[]> | null = null

/** The rendered set. Rendered once per process (a few hundred ms), then reused. */
export function loadStockAvatars(): Promise<readonly StockAvatar[]> {
  cache ??= Promise.all(
    STOCK_LOOKS.map(async (look, slot): Promise<StockAvatar> => ({
      id: await stockIdFor(slot),
      mime: 'image/webp',
      bytes: await encodeStoredWebp(renderAvatarPng(look, 256)),
    })),
  )
  return cache
}
