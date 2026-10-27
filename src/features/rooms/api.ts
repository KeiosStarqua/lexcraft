import { queryOptions } from '@tanstack/react-query'
import type { RoomListing } from '@/core'

/** The two same-origin HTTP calls of the rooms server (plan 4.2). */

export class RoomsApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RoomsApiError'
  }
}

const isListing = (value: unknown): value is RoomListing => {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Record<string, unknown>
  return (
    typeof row.code === 'string' &&
    typeof row.host === 'string' &&
    typeof row.seats === 'number' &&
    typeof row.maxPlayers === 'number' &&
    Array.isArray(row.languages)
  )
}

/** Open (lobby, free seat) rooms of one venue, newest first. */
export async function fetchOpenRooms(venue: string, signal?: AbortSignal): Promise<RoomListing[]> {
  let response: Response
  try {
    response = await fetch(`/api/rooms?venue=${encodeURIComponent(venue)}`, { signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new RoomsApiError('Could not reach the rooms server.')
  }
  if (!response.ok) throw new RoomsApiError('Could not load the open rooms.')
  const data: unknown = await response.json().catch(() => null)
  if (!Array.isArray(data)) throw new RoomsApiError('Could not read the open rooms.')
  return data.filter(isListing)
}

/** Polled every 3 s and on focus (plan 3.2). */
export const OPEN_ROOMS_POLL_MS = 3000

export function openRoomsQueryOptions(venue: string, enabled = true) {
  return queryOptions({
    queryKey: ['rooms', 'open', venue],
    queryFn: ({ signal }) => fetchOpenRooms(venue, signal),
    enabled,
    staleTime: 0,
    refetchInterval: OPEN_ROOMS_POLL_MS,
    refetchOnWindowFocus: true,
    retry: false,
  })
}

export interface CreateRoomRequest {
  readonly venue: string
  readonly table?: string | undefined
  readonly config: { readonly maxPlayers: number; readonly languages: readonly string[] }
}

/** Creates an empty lobby; the creator then connects and joins as the host. */
export async function createRoomRequest(request: CreateRoomRequest): Promise<{ code: string }> {
  let response: Response
  try {
    response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        venue: request.venue,
        ...(request.table === undefined ? {} : { table: request.table }),
        config: request.config,
      }),
    })
  } catch {
    throw new RoomsApiError('Could not reach the rooms server. Check your connection and try again.')
  }
  const data: unknown = await response.json().catch(() => null)
  const body = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  if (!response.ok) {
    const detail = typeof body.error === 'object' && body.error !== null ? (body.error as Record<string, unknown>) : {}
    const message = typeof detail.message === 'string' ? detail.message : 'Could not create the room. Try again.'
    throw new RoomsApiError(message)
  }
  if (typeof body.code !== 'string') throw new RoomsApiError('Could not create the room. Try again.')
  return { code: body.code }
}
