import { describe, expect, test } from 'bun:test'
import { initialsOf } from './initials'

describe('initialsOf', () => {
  test('two words give two letters', () => expect(initialsOf('Minh Anh')).toBe('MA'))
  test('one word gives one letter', () => expect(initialsOf('lan')).toBe('L'))
  test('only the first two words count', () => expect(initialsOf('Nguyễn Văn An')).toBe('NV'))
  test('keeps a whole emoji', () => expect(initialsOf('😀 Bia')).toBe('😀B'))
  test('empty is a question mark', () => expect(initialsOf('   ')).toBe('?'))
})
