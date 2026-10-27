import { describe, expect, test } from 'bun:test'
import { sanitizeNickname, type RoomListing } from '@/core'
import {
  inviteUrl,
  isRoomCode,
  normalizeRoomCode,
  sortRoomsForTable,
  venueChipText,
  venueLabel,
} from './labels'

const listing = (code: string, table: string | null, createdAt: number): RoomListing => ({
  code,
  host: 'H',
  table,
  seats: 1,
  maxPlayers: 2,
  languages: ['vi'],
  createdAt,
})

describe('venue chip', () => {
  test('venue and table', () => {
    expect(venueChipText('beer-house', 'T07')).toBe('Beer House · Table T07')
  })
  test('table only, venue only, neither', () => {
    expect(venueChipText(undefined, 'T07')).toBe('Table T07')
    expect(venueChipText('beer-house', undefined)).toBe('Beer House')
    expect(venueChipText(undefined, undefined)).toBeNull()
    expect(venueChipText('open', undefined)).toBeNull()
  })
  test('venueLabel title-cases slugs', () => {
    expect(venueLabel('beer-house')).toBe('Beer House')
    expect(venueLabel('x')).toBe('X')
  })
})

describe('room codes', () => {
  test('normalize uppercases and strips spaces and dashes', () => {
    expect(normalizeRoomCode(' k7-qm ')).toBe('K7QM')
  })
  test('isRoomCode follows the code alphabet (no I, L, O, 0, 1)', () => {
    expect(isRoomCode('K7QM')).toBe(true)
    expect(isRoomCode('K7Q')).toBe(false)
    expect(isRoomCode('K7QMX')).toBe(false)
    expect(isRoomCode('K7Q1')).toBe(false)
    expect(isRoomCode('KOQM')).toBe(false)
  })
  test('invite link', () => {
    expect(inviteUrl('https://lexcraft.openfarmgroup.com', 'K7QM')).toBe(
      'https://lexcraft.openfarmgroup.com/rooms/K7QM',
    )
  })
})

describe('room list order', () => {
  test('rooms of my table first, server order otherwise', () => {
    const rooms = [listing('AAAA', 'T01', 3), listing('BBBB', 'T07', 2), listing('CCCC', null, 1), listing('DDDD', 'T07', 0)]
    expect(sortRoomsForTable(rooms, 'T07').map((room) => room.code)).toEqual(['BBBB', 'DDDD', 'AAAA', 'CCCC'])
    expect(sortRoomsForTable(rooms, undefined).map((room) => room.code)).toEqual(['AAAA', 'BBBB', 'CCCC', 'DDDD'])
  })
})

describe('nickname sanitising (core rule the form relies on)', () => {
  test('trims, collapses spaces, caps at 16, drops control characters', () => {
    expect(sanitizeNickname('  An   Binh  ')).toBe('An Binh')
    expect(sanitizeNickname('a'.repeat(40))).toBe('a'.repeat(16))
    expect(sanitizeNickname('x\u0000y\u200Bz')).toBe('xyz')
  })
  test('empty after cleaning is rejected', () => {
    expect(sanitizeNickname('   ')).toBeNull()
    expect(sanitizeNickname('\u0007')).toBeNull()
  })
  test('keeps Vietnamese letters composed', () => {
    expect(sanitizeNickname('Bi\u0300nh')).toBe('Bình')
  })
})
