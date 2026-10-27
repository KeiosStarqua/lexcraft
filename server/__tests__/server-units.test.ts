import { describe, expect, test } from 'bun:test'
import { DictionaryLoadError, createRoomCode, createToken, type RoomEngine } from '@/core'
import { ConfigError, DEFAULT_DICTIONARY_DIR, loadConfig } from '../config'
import { createDictionaryStore, createFsWordListSource } from '../dictionaries'
import { createCsprngRandom } from '../random'
import { createRoomEngine } from '../room-engine'

describe('loadConfig', () => {
  test('production defaults', () => {
    expect(loadConfig({})).toEqual({
      port: 3021,
      hostname: '0.0.0.0',
      dev: false,
      allowedOrigins: ['https://lexcraft.openfarmgroup.com'],
      dictionaryDir: DEFAULT_DICTIONARY_DIR,
    })
  })

  test('LEXCRAFT_DEV=1 binds 127.0.0.1:3021', () => {
    const dev = loadConfig({ LEXCRAFT_DEV: '1' })
    expect(dev).toMatchObject({ dev: true, hostname: '127.0.0.1', port: 3021 })
  })

  test('the four variables override the defaults', () => {
    expect(
      loadConfig({
        PORT: '4000',
        HOST: '127.0.0.1',
        ALLOWED_ORIGINS: 'https://a.test, https://b.test/',
        DICTIONARY_DIR: '/words',
      }),
    ).toEqual({
      port: 4000,
      hostname: '127.0.0.1',
      dev: false,
      allowedOrigins: ['https://a.test', 'https://b.test/'],
      dictionaryDir: '/words',
    })
  })

  test('bad values are rejected', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(ConfigError)
    expect(() => loadConfig({ PORT: '70000' })).toThrow(ConfigError)
    expect(() => loadConfig({ ALLOWED_ORIGINS: 'lexcraft.test' })).toThrow(ConfigError)
  })
})

describe('createCsprngRandom', () => {
  test('returns floats in [0, 1) that are not repeating', () => {
    const random = createCsprngRandom()
    const values = Array.from({ length: 2000 }, random)
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
    expect(new Set(values).size).toBe(values.length)
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length
    expect(mean).toBeGreaterThan(0.45)
    expect(mean).toBeLessThan(0.55)
  })

  test('feeds the core token and code helpers', () => {
    const random = createCsprngRandom()
    expect(createToken(random)).toMatch(/^[A-Za-z0-9]{24}$/)
    expect(createToken(random)).not.toBe(createToken(random))
    expect(createRoomCode(random, () => false)).toMatch(/^[A-HJKMNP-Z2-9]{4}$/)
  })
})

describe('dictionary store and room engine', () => {
  const config = { maxPlayers: 2, languages: ['vi'] }

  test('a missing list is an error, never the permissive stub', async () => {
    const store = createDictionaryStore(createFsWordListSource('/definitely/not/here'))
    await expect(store.ensure(['en'])).rejects.toBeInstanceOf(DictionaryLoadError)
    expect(store.dictionaryFor(['en'])).toBeNull()
    const engine: RoomEngine = createRoomEngine({ dictionaries: store, random: Math.random })
    const started = engine.start({ config, playerNames: ['An', 'Binh'] })
    expect(started.ok).toBe(false)
    if (!started.ok) expect(started.error.code).toBe('server-busy')
  })

  test('the committed lists load and start a game; unsupported languages never load', async () => {
    const store = createDictionaryStore(createFsWordListSource(DEFAULT_DICTIONARY_DIR))
    await store.ensure(['en', 'vi'])
    const engine = createRoomEngine({ dictionaries: store, random: createCsprngRandom() })
    const started = engine.start({ config, playerNames: ['An', 'Binh'] })
    expect(started.ok).toBe(true)
    if (started.ok) expect(started.game.racks.map((rack) => rack.length)).toEqual([7, 7])
    await expect(store.ensure(['fr'])).rejects.toThrow()
  })
})
