import { queryOptions } from '@tanstack/react-query'
import type { ChallengeInput, RoomListing } from '@/core'

/** The two same-origin HTTP calls of the rooms server (plan 4.2). */

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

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
  /** Friendly Bet proposal (plan 4.2); left out for plain Friendly. */
  readonly challenge?: ChallengeInput | undefined
}

/** Creates an empty lobby; the creator then connects and joins as the host. */
export async function createRoomRequest(
  request: CreateRoomRequest,
  fetchImpl: FetchLike = fetch,
): Promise<{ code: string }> {
  let response: Response
  try {
    response = await fetchImpl('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        venue: request.venue,
        ...(request.table === undefined ? {} : { table: request.table }),
        config: request.config,
        ...(request.challenge && request.challenge.mode !== 'friendly' ? { challenge: request.challenge } : {}),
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

// ---------------------------------------------------------------- room ticket (plan unit A4)

/** What asking the account service for a room ticket came to. */
export type TicketResult =
  /** Signed in: a 60 s ticket that proves who is joining. */
  | { readonly kind: 'ticket'; readonly ticket: string }
  /** Not signed in (`401`): join as a guest. Not an error. */
  | { readonly kind: 'guest' }
  /** The account service did not answer properly (down, slow, `5xx`, not JSON). */
  | { readonly kind: 'failed' }

/** Gives up on the account service after this long, so a hung one cannot hold a join past the server's 10 s limit. */
export const TICKET_TIMEOUT_MS = 3000

/**
 * `POST /api/account/ticket` (same origin, session cookie). Never throws: the
 * account service is optional, so every failure is a result and the join
 * carries on as a guest.
 */
export async function fetchRoomTicket(fetchImpl: FetchLike = fetch, timeoutMs = TICKET_TIMEOUT_MS): Promise<TicketResult> {
  let response: Response
  try {
    response = await fetchImpl('/api/account/ticket', {
      method: 'POST',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return { kind: 'failed' }
  }
  if (response.status === 401) return { kind: 'guest' }
  if (!response.ok) return { kind: 'failed' }
  const data: unknown = await response.json().catch(() => null)
  const ticket = typeof data === 'object' && data !== null ? (data as Record<string, unknown>).ticket : undefined
  return typeof ticket === 'string' && ticket.length > 0 ? { kind: 'ticket', ticket } : { kind: 'failed' }
}

// ---------------------------------------------------------------- age affirmation (plan 4.2)

/**
 * Tells the profile that the player ticked "18 or older" (`PUT /api/account/profile`).
 * Best effort and silent: a guest (`401`) or a down account service just keeps the
 * device flag, so this never blocks creating a room.
 */
export async function affirmAgeOnProfile(fetchImpl: FetchLike = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl('/api/account/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ageAffirmed: true }),
    })
    return response.ok
  } catch {
    return false
  }
}
