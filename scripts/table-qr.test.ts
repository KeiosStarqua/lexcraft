import { describe, expect, test } from 'bun:test'
import { DEFAULT_ORIGIN, UsageError, parseArgs, qrSvg, tableUrl } from './table-qr'

describe('table-qr', () => {
  test('builds the exact table URL', () => {
    expect(tableUrl(DEFAULT_ORIGIN, 'beer-house', 'T07')).toBe(
      'https://lexcraft.openfarmgroup.com/rooms?venue=beer-house&table=T07',
    )
  })

  test('rejects invalid labels', () => {
    expect(() => tableUrl(DEFAULT_ORIGIN, 'Beer House', 'T01')).toThrow(UsageError)
    expect(() => tableUrl(DEFAULT_ORIGIN, 'beer-house', 'T 01')).toThrow(UsageError)
    expect(() => tableUrl(DEFAULT_ORIGIN, 'beer-house', 'TABLE-123')).toThrow(UsageError)
  })

  test('parses args and dedupes tables', () => {
    expect(parseArgs(['beer-house', 'T01', 'T01', 'T07']).tables).toEqual(['T01', 'T07'])
    expect(() => parseArgs(['beer-house'])).toThrow(UsageError)
  })

  test('renders an svg', () => {
    expect(qrSvg(tableUrl(DEFAULT_ORIGIN, 'beer-house', 'T01'))).toStartWith('<svg')
  })
})
