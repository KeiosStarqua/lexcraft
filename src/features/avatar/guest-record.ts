import { useSyncExternalStore } from 'react'
import { isAvatarDeleteKey, isAvatarId, type AvatarDeleteKey, type AvatarId } from '@/core'

/**
 * A guest's avatar on this device (DESIGN.md "Selfie avatar"): its id and the
 * secret `deleteKey` that proves ownership. A stock avatar has no key. The
 * record is the only thing that remembers a guest avatar across a reload.
 */

export interface GuestAvatar {
  readonly id: AvatarId
  readonly deleteKey: AvatarDeleteKey | null
}

export const GUEST_AVATAR_KEY = 'lexcraft.avatar.guest'

/** Parses the stored text; anything malformed is `null` (never a half-valid record). */
export function parseGuestAvatar(text: string | null): GuestAvatar | null {
  if (text === null) return null
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const { id, deleteKey } = value as { id?: unknown; deleteKey?: unknown }
  if (!isAvatarId(id)) return null
  if (deleteKey === null || deleteKey === undefined) return { id, deleteKey: null }
  return isAvatarDeleteKey(deleteKey) ? { id, deleteKey } : null
}

export function serializeGuestAvatar(record: GuestAvatar): string {
  return JSON.stringify({ id: record.id, deleteKey: record.deleteKey })
}

const listeners = new Set<() => void>()
let cachedText: string | null | undefined
let cachedRecord: GuestAvatar | null = null
/** Holds the record when storage is unavailable (private mode), so the avatar lasts until reload. */
let memory: GuestAvatar | null | undefined

function readText(): string | null {
  try {
    return window.localStorage.getItem(GUEST_AVATAR_KEY)
  } catch {
    return null
  }
}

/** Stable object per stored text, as `useSyncExternalStore` requires. */
export function readGuestAvatar(): GuestAvatar | null {
  if (memory !== undefined) return memory
  const text = readText()
  if (text !== cachedText) {
    cachedText = text
    cachedRecord = parseGuestAvatar(text)
  }
  return cachedRecord
}

function notify(): void {
  for (const listener of listeners) listener()
}

export function writeGuestAvatar(record: GuestAvatar): void {
  try {
    window.localStorage.setItem(GUEST_AVATAR_KEY, serializeGuestAvatar(record))
    memory = undefined
  } catch {
    memory = record
  }
  notify()
}

export function clearGuestAvatar(): void {
  try {
    window.localStorage.removeItem(GUEST_AVATAR_KEY)
    memory = undefined
  } catch {
    memory = null
  }
  notify()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** The guest avatar of this device, live; `null` on the server render and when none is saved. */
export function useGuestAvatar(): GuestAvatar | null {
  return useSyncExternalStore(subscribe, readGuestAvatar, () => null)
}
