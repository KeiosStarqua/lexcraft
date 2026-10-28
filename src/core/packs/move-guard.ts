import type { MoveError } from '../schema/events'

/**
 * Shape checks for moves that come from outside typed code (a UI bug, a
 * message from the network). The contract says an illegal move returns
 * `{ ok: false }` and never throws, so a pack runs its move through the guard
 * for its own kinds before it reads any field.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCoord = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value)

export const malformedMove = (): MoveError => ({ code: 'bad-move', message: 'That move is not understood' })

/** A list of `{ x, y, letter }` placements (a `blank` flag, when present, is a boolean). */
export function isPlacementList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        isCoord(item.x) &&
        isCoord(item.y) &&
        typeof item.letter === 'string' &&
        (item.blank === undefined || typeof item.blank === 'boolean'),
    )
  )
}

/** A list of rack tile faces: `{ letter, blank? }`. */
export function isTileRefList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => isRecord(item) && typeof item.letter === 'string' && (item.blank === undefined || typeof item.blank === 'boolean'))
  )
}

export function isStringList(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** `null` when the move has the shape of one of `kinds`, otherwise the error to return. */
export function checkMoveShape(
  move: unknown,
  shapes: Readonly<Record<string, (move: Record<string, unknown>) => boolean>>,
): MoveError | null {
  if (!isRecord(move) || typeof move.kind !== 'string') return malformedMove()
  const shape = Object.hasOwn(shapes, move.kind) ? shapes[move.kind] : undefined
  if (!shape) return { code: 'unknown-move', message: `Unknown move: ${move.kind}` }
  return shape(move) ? null : malformedMove()
}

export const optionalCoord = (value: unknown): boolean => value === undefined || isCoord(value)
export const requiredCoord = isCoord
