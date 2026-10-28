import { isAvatarId, type AvatarId } from '@/core'

/**
 * What the Rooms feature remembers in the browser (plan 3.2): the nickname, one
 * secret seat token per room code (for auto-rejoin), and the last room. All keys
 * live under `lexcraft.rooms.*`. Storage can be unavailable (private mode), so
 * every access is guarded and falls back to memory.
 */

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function createMemoryStore(): KeyValueStore {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** `window.localStorage` / `sessionStorage` that never throws. */
export function createBrowserStore(kind: 'local' | 'session'): KeyValueStore {
  const fallback = createMemoryStore()
  const pick = (): Storage | null => {
    try {
      if (typeof window === 'undefined') return null
      return kind === 'local' ? window.localStorage : window.sessionStorage
    } catch {
      return null
    }
  }
  return {
    getItem(key) {
      try {
        return pick()?.getItem(key) ?? fallback.getItem(key)
      } catch {
        return fallback.getItem(key)
      }
    },
    setItem(key, value) {
      try {
        const store = pick()
        if (store) store.setItem(key, value)
        else fallback.setItem(key, value)
      } catch {
        fallback.setItem(key, value)
      }
    },
    removeItem(key) {
      fallback.removeItem(key)
      try {
        pick()?.removeItem(key)
      } catch {
        // Nothing to clean up.
      }
    },
  }
}

export interface LastRoom {
  readonly code: string
  readonly venue: string
  readonly table: string | null
}

export interface RoomsStorage {
  nickname: { get(): string | null; set(value: string): void }
  /** Seat token of a room (secret; proves ownership of the seat on rejoin). */
  token: { get(code: string): string | null; set(code: string, token: string): void; clear(code: string): void }
  /** The room to offer "Rejoin" for. */
  last: { get(): LastRoom | null; set(room: LastRoom): void; clear(): void }
  /**
   * The avatar id of a guest's own selfie on this device (plan unit A4: pass-through
   * in `join`). Read-only here: the avatar feature owns the record.
   */
  avatar: { get(): AvatarId | null }
  /** "I am 18 or older" on this device (Friendly Bet, plan 4.2); a signed-in player's profile remembers it too. */
  age: { get(): boolean; set(): void }
  /** The guest confirmed a nickname for this room in this tab (so the invite page can join straight away). */
  intent: { has(code: string): boolean; mark(code: string): void }
}

/** The guest avatar record the avatar feature writes (`{ id, deleteKey }`); only `id` is read, and only to be sent along in `join`. */
export const GUEST_AVATAR_KEY = 'lexcraft.avatar.guest'
export const NICKNAME_KEY = 'lexcraft.rooms.nickname'
export const AGE_KEY = 'lexcraft.rooms.age18'
export const LAST_KEY = 'lexcraft.rooms.last'
export const tokenKey = (code: string): string => `lexcraft.rooms.token.${code}`
export const intentKey = (code: string): string => `lexcraft.rooms.join.${code}`

function parseLast(raw: string | null): LastRoom | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const { code, venue, table } = value as Record<string, unknown>
    if (typeof code !== 'string' || typeof venue !== 'string') return null
    if (table !== null && typeof table !== 'string') return null
    return { code, venue, table }
  } catch {
    return null
  }
}

function parseGuestAvatarId(raw: string | null): AvatarId | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const { id } = value as { id?: unknown }
    return isAvatarId(id) ? id : null
  } catch {
    return null
  }
}

export function createRoomsStorage(local: KeyValueStore, session: KeyValueStore): RoomsStorage {
  return {
    nickname: {
      get: () => local.getItem(NICKNAME_KEY),
      set: (value) => local.setItem(NICKNAME_KEY, value),
    },
    token: {
      get: (code) => local.getItem(tokenKey(code)),
      set: (code, token) => local.setItem(tokenKey(code), token),
      clear: (code) => local.removeItem(tokenKey(code)),
    },
    last: {
      get: () => parseLast(local.getItem(LAST_KEY)),
      set: (room) => local.setItem(LAST_KEY, JSON.stringify(room)),
      clear: () => local.removeItem(LAST_KEY),
    },
    age: {
      get: () => local.getItem(AGE_KEY) === '1',
      set: () => local.setItem(AGE_KEY, '1'),
    },
    avatar: { get: () => parseGuestAvatarId(local.getItem(GUEST_AVATAR_KEY)) },
    intent: {
      has: (code) => session.getItem(intentKey(code)) !== null,
      mark: (code) => session.setItem(intentKey(code), '1'),
    },
  }
}

let shared: RoomsStorage | null = null

/** The app-wide storage (browser local + session storage). */
export function getRoomsStorage(): RoomsStorage {
  shared ??= createRoomsStorage(createBrowserStore('local'), createBrowserStore('session'))
  return shared
}
