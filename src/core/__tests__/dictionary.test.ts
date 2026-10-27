import { beforeAll, describe, expect, test } from 'bun:test'
import {
  createGame,
  createDefaultBoard,
  createLanguageDictionary,
  createSeededRandom,
  createWordListDictionary,
  DictionaryLoadError,
  loadDictionary,
  loadGameDictionary,
  parseWordList,
  placeMove,
  UnsupportedLanguageError,
  type Dictionary,
} from '@/core'
import { across, newGame, readWordListFile, withRack } from './helpers'

let en: Dictionary
let vi: Dictionary

beforeAll(async () => {
  en = await loadDictionary('en', readWordListFile)
  vi = await loadDictionary('vi', readWordListFile)
})

describe('parseWordList', () => {
  test('trims lines and skips blanks and # comments', () => {
    expect(parseWordList('# note\n cat \r\n\ndog\n')).toEqual(['cat', 'dog'])
  })
})

describe('real en dictionary', () => {
  test('accepts common words in any case', () => {
    for (const word of ['cat', 'CAT', 'Crossword', 'quiz', 'zebra', 'jumped', 'be', 'qi']) {
      expect(en.has(word)).toBe(true)
    }
  })

  test('rejects nonsense, single letters, digits and non A–Z text', () => {
    for (const word of ['qzxv', 'asdfgh', 'a', '', 'cat1', 'ca t', 'ăn', 'đường']) {
      expect(en.has(word)).toBe(false)
    }
  })

  test('is a trimmed list: common words in, obscure fragments out', () => {
    expect(en.has('aa')).toBe(true)
    expect(en.has('xyzzy')).toBe(false)
  })
})

describe('real vi dictionary', () => {
  test('accepts toneless syllables of real words, with or without tones', () => {
    // viet nam, nguoi, duong, tieng, quoc, giang, khuya, hoa, yeu, an (Ă tile), oi
    for (const word of ['VIỆT', 'viêt', 'NAM', 'NGƯƠI', 'ĐƯƠNG', 'TIÊNG', 'QUÔC', 'GIANG', 'KHUYA', 'HOA', 'YÊU', 'ĂN', 'ƠI', 'đi']) {
      expect(vi.has(word)).toBe(true)
    }
  })

  test('matches tone-insensitively using the engine normalization', () => {
    expect(vi.has('đường')).toBe(vi.has('ĐƯƠNG'))
    expect(vi.has('Nguyễn')).toBe(true)
    expect(vi.has('viet')).toBe(false) // modifiers are letters: viêt, not viet
  })

  test('keeps letter modifiers distinct from base letters', () => {
    expect(vi.has('ĂN')).toBe(true)
    expect(vi.has('ƠI')).toBe(true)
    expect(vi.has('ĐI')).toBe(true)
    expect(vi.has('DI')).toBe(true)
    expect(vi.has('ĐX')).toBe(false)
  })

  test('rejects nonsense and invalid spelling', () => {
    for (const word of ['xyz', 'bcd', 'aa', 'ngh', 'zzz', 'ce', 'ci', 'ka', 'ghu', 'a', '', 'ab1', 'ba ba']) {
      expect(vi.has(word)).toBe(false)
    }
  })
})

describe('language dictionaries', () => {
  test('unsupported languages throw UnsupportedLanguageError', async () => {
    expect(() => createLanguageDictionary('fr', 'chat')).toThrow(UnsupportedLanguageError)
    await expect(loadDictionary('de', readWordListFile)).rejects.toBeInstanceOf(UnsupportedLanguageError)
    await expect(loadGameDictionary(['en', 'es'], readWordListFile)).rejects.toBeInstanceOf(
      UnsupportedLanguageError,
    )
  })

  test('a failed read is a DictionaryLoadError', async () => {
    const failing = () => Promise.reject(new Error('offline'))
    await expect(loadDictionary('en', failing)).rejects.toBeInstanceOf(DictionaryLoadError)
  })

  test('createWordListDictionary builds from any words', () => {
    const dictionary = createWordListDictionary('en', ['Cat', 'dog'])
    expect(dictionary.has('CAT')).toBe(true)
    expect(dictionary.has('bird')).toBe(false)
  })
})

describe('loadGameDictionary', () => {
  test('ORs the selected languages', async () => {
    const { dictionary, failed } = await loadGameDictionary(['en', 'vi'], readWordListFile)
    expect(failed).toEqual([])
    expect(dictionary.has('QUIZ')).toBe(true) // en only
    expect(dictionary.has('NGƯƠI')).toBe(true) // vi only
    expect(dictionary.has('QZXV')).toBe(false)
  })

  test('a single language does not accept the other', async () => {
    const english = (await loadGameDictionary(['en'], readWordListFile)).dictionary
    const vietnamese = (await loadGameDictionary(['vi'], readWordListFile)).dictionary
    expect(english.has('NGƯƠI')).toBe(false)
    expect(vietnamese.has('QUIZ')).toBe(false)
  })

  test('falls back to the stub for a language that fails to load', async () => {
    const source = (language: string) =>
      language === 'vi' ? Promise.reject(new Error('offline')) : readWordListFile(language)
    const { dictionary, failed } = await loadGameDictionary(['en', 'vi'], source)
    expect(failed).toEqual(['vi'])
    expect(dictionary.has('QZXV')).toBe(true) // stub is permissive
  })
})

describe('real dictionaries in a game', () => {
  test('placeMove accepts a real word and rejects a nonsense word', async () => {
    const { dictionary } = await loadGameDictionary(['en'], readWordListFile)
    const state = withRack(newGame({ dictionary }), [...'CATQZXV'])
    expect(placeMove(state, across(6, 7, 'CAT')).ok).toBe(true)
    expect(placeMove(state, across(6, 7, 'QZXV'))).toMatchObject({
      ok: false,
      error: { code: 'invalid-word', words: ['QZXV'] },
    })
  })

  test('vi game accepts a toneless vi syllable made of vi tiles', async () => {
    const { dictionary } = await loadGameDictionary(['vi'], readWordListFile)
    const state = createGame(
      { players: [{ name: 'A' }], languages: ['vi'], board: createDefaultBoard() },
      { dictionary, random: createSeededRandom(1) },
    )
    const ready = withRack(state, [...'NGƯƠIA'])
    expect(placeMove(ready, across(5, 7, 'NGƯƠI')).ok).toBe(true)
    expect(placeMove(withRack(state, [...'XYZBCDG']), across(6, 7, 'XY')).ok).toBe(false)
  })
})
