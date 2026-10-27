import { describe, expect, test } from 'bun:test'
import { createDefaultBoard, serializeBoard, setCell } from '@/core'
import { boardFileName, boardToJsonText, parseBoardFile } from './board-file'
import { DRAFT_STORAGE_KEY, loadDraft, saveDraft } from './draft-storage'

describe('board file', () => {
  const board = setCell(createDefaultBoard(8, 6), 0, 0, 'word-3')

  test('exports valid board JSON v1 that imports back', () => {
    const text = boardToJsonText(board)
    expect(JSON.parse(text)).toEqual(serializeBoard(board))
    expect(parseBoardFile(text)).toEqual({ ok: true, board })
    expect(text.trimEnd().split('\n').length).toBe(6 + 7) // one line per row plus the wrapper
  })

  test('imports a file with a byte order mark and rejects junk', () => {
    expect(parseBoardFile(`\uFEFF${JSON.stringify(serializeBoard(board))}`).ok).toBe(true)
    expect(parseBoardFile('hello').ok).toBe(false)
    expect(parseBoardFile('{"version":2,"width":5,"height":5,"cells":[]}').ok).toBe(false)
  })

  test('names the file after the size', () => {
    expect(boardFileName(board)).toBe('lexcraft-board-8x6.json')
  })
})

describe('draft storage', () => {
  const memory = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [[DRAFT_STORAGE_KEY, initial]])
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    }
  }

  test('saves and loads a board', () => {
    const board = setCell(createDefaultBoard(7, 7), 1, 1, 'blocked')
    const storage = memory()
    expect(loadDraft(storage)).toBeNull()
    saveDraft(storage, board)
    expect(loadDraft(storage)).toEqual(board)
  })

  test('ignores a corrupt draft and survives a failing storage', () => {
    expect(loadDraft(memory('{broken'))).toBeNull()
    const failing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
    }
    expect(loadDraft(failing)).toBeNull()
    expect(() => saveDraft(failing, createDefaultBoard())).not.toThrow()
  })
})
