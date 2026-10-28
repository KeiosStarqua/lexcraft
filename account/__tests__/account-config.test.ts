import { describe, expect, test } from 'bun:test'
import { ConfigError, DEFAULT_DEV_DATA_DIR, assertDevSafe, googleEnabled, loadConfig } from '../config'
import { startAccountServer } from '../server'
import { AUTH_SECRET, testConfig } from './helpers'

const prod = { BETTER_AUTH_SECRET: AUTH_SECRET }

describe('loadConfig', () => {
  test('production defaults', () => {
    const config = loadConfig(prod)
    expect(config).toMatchObject({
      port: 3022,
      hostname: '0.0.0.0',
      dev: false,
      allowedOrigins: ['https://lexcraft.openfarmgroup.com'],
      betterAuthUrl: 'https://lexcraft.openfarmgroup.com',
      dataDir: '/data',
      ticketSecret: null,
      internalToken: null,
      googleClientId: null,
      avatarProvider: 'off',
      avatarDailyCap: 150,
    })
    expect(googleEnabled(config)).toBe(false)
  })

  test('dev defaults bind loopback, use a dev secret and the Vite origin', () => {
    const config = loadConfig({ LEXCRAFT_DEV: '1' })
    expect(config).toMatchObject({ dev: true, hostname: '127.0.0.1', betterAuthUrl: 'http://localhost:3000', dataDir: DEFAULT_DEV_DATA_DIR })
  })

  test('production needs BETTER_AUTH_SECRET, and secrets must be long enough', () => {
    expect(() => loadConfig({})).toThrow(ConfigError)
    expect(() => loadConfig({ BETTER_AUTH_SECRET: 'short' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, ACCOUNT_TICKET_SECRET: 'short' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, ACCOUNT_INTERNAL_TOKEN: 'short' })).toThrow(ConfigError)
  })

  test('Google needs both values or neither', () => {
    expect(() => loadConfig({ ...prod, GOOGLE_CLIENT_ID: 'id' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, GOOGLE_CLIENT_SECRET: 'secret' })).toThrow(ConfigError)
    expect(googleEnabled(loadConfig({ ...prod, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }))).toBe(true)
  })

  test('rejects bad port, origins, URL and avatar settings', () => {
    expect(() => loadConfig({ ...prod, PORT: 'abc' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, ALLOWED_ORIGINS: 'not a url' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, BETTER_AUTH_URL: 'ftp://x' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, AVATAR_PROVIDER: 'openai' })).toThrow(ConfigError)
    expect(() => loadConfig({ ...prod, AVATAR_DAILY_CAP: '-1' })).toThrow(ConfigError)
  })

  test('LEXCRAFT_DEV=1 with a non-loopback BETTER_AUTH_URL or HOST is refused', () => {
    expect(() => loadConfig({ LEXCRAFT_DEV: '1', BETTER_AUTH_URL: 'https://lexcraft.openfarmgroup.com' })).toThrow(/loopback/)
    expect(() => loadConfig({ LEXCRAFT_DEV: '1', BETTER_AUTH_URL: 'http://192.168.1.5:3000' })).toThrow(ConfigError)
    expect(() => loadConfig({ LEXCRAFT_DEV: '1', HOST: '0.0.0.0' })).toThrow(/loopback/)
    expect(loadConfig({ LEXCRAFT_DEV: '1', BETTER_AUTH_URL: 'http://127.0.0.1:3000' }).dev).toBe(true)
    expect(loadConfig({ ...prod, BETTER_AUTH_URL: 'https://example.test' }).dev).toBe(false)
  })

  test('the server repeats the dev guard for a hand-built config', async () => {
    const bad = testConfig({ dev: true, betterAuthUrl: 'https://lexcraft.test' })
    expect(() => assertDevSafe(bad)).toThrow(ConfigError)
    await expect(startAccountServer(bad, { logger: () => {} })).rejects.toThrow(ConfigError)
  })
})
