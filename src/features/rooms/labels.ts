import {
  DEFAULT_VENUE,
  LANGUAGES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type RoomListing,
} from '@/core'

/** "beer-house" -> "Beer House". */
export function venueLabel(venue: string): string {
  return venue
    .split('-')
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

/**
 * Text of the venue/table chip ("Beer House · Table T07"), or `null` when the
 * guest did not come through a venue link (plain `/rooms`).
 */
export function venueChipText(venue: string | undefined, table: string | undefined): string | null {
  const hasVenue = venue !== undefined && venue !== DEFAULT_VENUE
  if (!hasVenue && table === undefined) return null
  const parts: string[] = []
  if (hasVenue) parts.push(venueLabel(venue))
  if (table !== undefined) parts.push(`Table ${table}`)
  return parts.join(' · ')
}

export function languageLabel(code: string): string {
  return LANGUAGES.find((language) => language.code === code)?.nativeLabel ?? code.toUpperCase()
}

/** Uppercases and strips spaces and dashes ("ab c-d" -> "ABCD"). */
export function normalizeRoomCode(input: string): string {
  return input.replace(/[\s-]+/gu, '').toUpperCase()
}

export function isRoomCode(code: string): boolean {
  return (
    code.length === ROOM_CODE_LENGTH && [...code].every((char) => ROOM_CODE_ALPHABET.includes(char))
  )
}

export function inviteUrl(origin: string, code: string): string {
  return `${origin}/rooms/${code}`
}

/** Rooms of the guest's own table first; otherwise the server order (newest first) is kept. */
export function sortRoomsForTable(
  rooms: readonly RoomListing[],
  table: string | undefined,
): RoomListing[] {
  if (table === undefined) return [...rooms]
  const same = rooms.filter((room) => room.table === table)
  const other = rooms.filter((room) => room.table !== table)
  return [...same, ...other]
}
