import { describe, expect, test } from 'bun:test'
import { roomsSearchSchema } from './search-schema'

describe('rooms search schema', () => {
  test('accepts the table QR params', () => {
    expect(roomsSearchSchema.parse({ venue: 'beer-house', table: 'T07' })).toEqual({
      venue: 'beer-house',
      table: 'T07',
    })
  })

  test('both are optional', () => {
    expect(roomsSearchSchema.parse({})).toEqual({ venue: undefined, table: undefined })
  })

  test('a numeric table (the router parses table=7 as a number) becomes a label', () => {
    expect(roomsSearchSchema.parse({ table: 7 }).table).toBe('7')
  })

  test('invalid labels are dropped, not fatal', () => {
    const parsed = roomsSearchSchema.parse({ venue: 'Beer House!', table: 'way-too-long-table' })
    expect(parsed.venue).toBeUndefined()
    expect(parsed.table).toBeUndefined()
    expect(roomsSearchSchema.parse({ venue: 'a'.repeat(33) }).venue).toBeUndefined()
    expect(roomsSearchSchema.parse({ venue: 'BEER' }).venue).toBeUndefined()
    expect(roomsSearchSchema.parse({ table: 'a b' }).table).toBeUndefined()
  })

  test('a valid label next to an invalid one is kept', () => {
    expect(roomsSearchSchema.parse({ venue: 'beer-house', table: '???' })).toEqual({
      venue: 'beer-house',
      table: undefined,
    })
  })
})
