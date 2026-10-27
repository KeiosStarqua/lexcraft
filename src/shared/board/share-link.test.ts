import { describe, expect, test } from 'bun:test'
import { createDefaultBoard, decodeBoardShare, encodeBoardShare } from '@/core'
import { boardHash, buildEditorShareUrl, readBoardHash } from './share-link'

describe('share link', () => {
  const board = createDefaultBoard(12, 9)
  const payload = encodeBoardShare(board)

  test('builds an editor URL with the board in the hash', () => {
    const url = buildEditorShareUrl('https://example.test/', payload)
    expect(url).toBe(`https://example.test/editor#board=${payload}`)
    expect(url.length).toBeLessThan(400)
  })

  test('reads the payload back from a URL hash and restores the board', () => {
    const hash = new URL(buildEditorShareUrl('https://example.test', payload)).hash
    expect(readBoardHash(hash)).toBe(payload)
    expect(decodeBoardShare(readBoardHash(hash) ?? '')).toEqual({ ok: true, board })
    expect(readBoardHash(boardHash(payload))).toBe(payload)
  })

  test('returns null when there is no board in the hash', () => {
    expect(readBoardHash('')).toBeNull()
    expect(readBoardHash('#')).toBeNull()
    expect(readBoardHash('#other=1')).toBeNull()
    expect(readBoardHash('#board=')).toBeNull()
  })
})
