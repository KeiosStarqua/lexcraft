import { describe, expect, test } from 'bun:test'
import { HEARTBEAT_MS, reconnectDelay, STALE_AFTER_MS } from './backoff'

describe('reconnect backoff', () => {
  test('1 s, 2 s, 4 s, then up to 10 s', () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(reconnectDelay)).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000, 10_000])
  })

  test('never exceeds 10 s and ignores bad attempts', () => {
    expect(reconnectDelay(-3)).toBe(1000)
    expect(reconnectDelay(1.9)).toBe(2000)
    expect(reconnectDelay(Number.MAX_SAFE_INTEGER)).toBe(10_000)
  })

  test('heartbeat is 25 s and dead-socket detection allows several missed beats', () => {
    expect(HEARTBEAT_MS).toBe(25_000)
    expect(STALE_AFTER_MS).toBeGreaterThan(2 * HEARTBEAT_MS)
  })
})
