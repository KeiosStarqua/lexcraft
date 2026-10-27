/**
 * Environment of the rooms server. Only these variables are read:
 * `PORT`, `HOST`, `ALLOWED_ORIGINS`, `DICTIONARY_DIR`, and `LEXCRAFT_DEV=1`
 * (dev defaults: `127.0.0.1:3021`, plus the Vite dev origin).
 */

export const DEFAULT_PORT = 3021
export const DEFAULT_SITE_ORIGIN = 'https://lexcraft.openfarmgroup.com'
export const DEFAULT_DICTIONARY_DIR = 'public/dictionaries'

export interface ServerConfig {
  readonly port: number
  readonly hostname: string
  readonly dev: boolean
  /** Exact origins allowed to open a WebSocket or POST. */
  readonly allowedOrigins: readonly string[]
  readonly dictionaryDir: string
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigError'
  }
}

type Env = Readonly<Record<string, string | undefined>>

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function loadConfig(env: Env): ServerConfig {
  const dev = text(env.LEXCRAFT_DEV) === '1'

  const rawPort = text(env.PORT)
  const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort)
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new ConfigError(`PORT is not valid: ${rawPort}`)

  const hostname = text(env.HOST) ?? (dev ? '127.0.0.1' : '0.0.0.0')

  const origins = (text(env.ALLOWED_ORIGINS) ?? DEFAULT_SITE_ORIGIN)
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
  for (const origin of origins) {
    if (!/^https?:\/\/[^/\s]+$/.test(origin.replace(/\/+$/, ''))) {
      throw new ConfigError(`ALLOWED_ORIGINS has an invalid origin: ${origin}`)
    }
  }

  return {
    port,
    hostname,
    dev,
    allowedOrigins: origins,
    dictionaryDir: text(env.DICTIONARY_DIR) ?? DEFAULT_DICTIONARY_DIR,
  }
}
