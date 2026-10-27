import { z } from 'zod'
import { TABLE_PATTERN, VENUE_PATTERN } from '@/core'

/** The router parses `table=7` as a number; labels are always strings. */
const label = (pattern: RegExp) =>
  z.preprocess(
    (value) => (typeof value === 'number' ? String(value) : value),
    z.string().regex(pattern).optional().catch(undefined),
  )

/**
 * `/rooms?venue=beer-house&table=T07` (the table QR). Both are free-form
 * labels, not authentication; an invalid value is dropped so a damaged QR still
 * opens the Rooms screen for the default venue.
 */
export const roomsSearchSchema = z.object({
  venue: label(VENUE_PATTERN),
  table: label(TABLE_PATTERN),
})

export type RoomsSearch = z.infer<typeof roomsSearchSchema>
