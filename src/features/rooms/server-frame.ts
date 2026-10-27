import type { RoomView, ServerMessage } from '@/core'

/**
 * Client-side parse of a server frame. `@/core` only parses client frames, so
 * this checks just what the UI relies on; anything else is ignored (`null`),
 * never thrown.
 */

type Obj = Record<string, unknown>

const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const STATUSES = ['lobby', 'playing', 'finished', 'closed']

function isView(value: unknown): value is RoomView {
  if (!isObject(value) || value.v !== 1) return false
  return (
    typeof value.code === 'string' &&
    typeof value.status === 'string' &&
    STATUSES.includes(value.status) &&
    typeof value.version === 'number' &&
    typeof value.mySeat === 'number' &&
    typeof value.host === 'number' &&
    isObject(value.config) &&
    Array.isArray(value.config.languages) &&
    Array.isArray(value.players) &&
    Array.isArray(value.myRack) &&
    (value.game === null || isObject(value.game))
  )
}

export function parseServerFrame(frame: unknown): ServerMessage | null {
  if (typeof frame !== 'string') return null
  let value: unknown
  try {
    value = JSON.parse(frame)
  } catch {
    return null
  }
  if (!isObject(value)) return null
  switch (value.type) {
    case 'pong':
      return { type: 'pong' }
    case 'view':
      return isView(value.view) ? { type: 'view', view: value.view } : null
    case 'joined':
      return typeof value.token === 'string' && isView(value.view)
        ? { type: 'joined', token: value.token, view: value.view }
        : null
    case 'error':
      return typeof value.code === 'string' && typeof value.message === 'string'
        ? ({
            type: 'error',
            code: value.code,
            message: value.message,
            ...(Array.isArray(value.words) ? { words: value.words as string[] } : {}),
          } as ServerMessage)
        : null
    default:
      return null
  }
}
