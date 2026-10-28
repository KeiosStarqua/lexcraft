import { describe, expect, test } from 'bun:test'
import { encodeBoardShare, createDefaultBoard, MAX_PACK_SHARE_PAYLOAD_LENGTH, PACK_IDS } from '@/core'
import { newGameSearchSchema } from './search-schema'

const parse = (input: Record<string, unknown> = {}) => newGameSearchSchema.parse(input)
const accepts = (input: Record<string, unknown>) => newGameSearchSchema.safeParse(input).success

describe('/new-game search params', () => {
  test('no params is a Lexcraft game (old links keep working)', () => {
    expect(parse()).toEqual({ mode: 'lexcraft' })
  })

  test('the board editor link (?board=) is Lexcraft with that board', () => {
    const board = encodeBoardShare(createDefaultBoard(9, 9))
    expect(parse({ board })).toEqual({ mode: 'lexcraft', board })
  })

  test.each(PACK_IDS)('accepts mode=%s, with a puzzle and a board', (mode) => {
    expect(parse({ mode })).toEqual({ mode })
    expect(parse({ mode, puzzle: 'mini-1' })).toEqual({ mode, puzzle: 'mini-1' })
    expect(parse({ mode, board: 'abc' })).toMatchObject({ mode, board: 'abc' })
  })

  test('rejects an unknown or non-string mode', () => {
    expect(accepts({ mode: 'chess' })).toBe(false)
    expect(accepts({ mode: 'Lexcraft' })).toBe(false)
    expect(accepts({ mode: 3 })).toBe(false)
  })

  test('rejects an oversized board payload or puzzle id', () => {
    expect(accepts({ board: 'x'.repeat(MAX_PACK_SHARE_PAYLOAD_LENGTH + 1) })).toBe(false)
    expect(accepts({ puzzle: 'p'.repeat(65) })).toBe(false)
  })
})
