/**
 * Environment of the rooms server. Only these variables are read:
 * `PORT`, `HOST`, `ALLOWED_ORIGINS`, `DICTIONARY_DIR`, `LEXCRAFT_DEV=1`
 * (dev defaults: `127.0.0.1:3021`, plus the Vite dev origin) and the optional
 * `ACCOUNT_TICKET_SECRET` (plan unit A4): the same value as the account
 * service, which lets the server verify the room tickets of signed-in players.
 * Unset, every join is a guest join and a ticket is ignored. Unit F2 adds the
 * optional pair `ACCOUNT_INTERNAL_URL` + `ACCOUNT_INTERNAL_TOKEN`: with both set,
 * a finished game is posted to the account service as a match record; with either
 * missing nothing is posted and nothing else changes.
 */

export const DEFAULT_PORT = 3021
export const DEFAULT_SITE_ORIGIN = 'https://lexcraft.openfarmgroup.com'
export const DEFAULT_DICTIONARY_DIR = 'public/dictionaries'
/** Same minimum as the account service, so a weak shared secret is refused on both sides. */
export const MIN_TICKET_SECRET_LENGTH = 32

export interface ServerConfig {
  readonly port: number
  readonly hostname: string
  readonly dev: boolean
  /** Exact origins allowed to open a WebSocket or POST. */
  readonly allowedOrigins: readonly string[]
  readonly dictionaryDir: string
  /** Shared HMAC key of room tickets; absent = tickets are not verified (guest joins only). Never logged. */
  readonly ticketSecret?: string
  /** Base URL of the account service (no trailing slash); records are posted only when this and the token are both set. */
  readonly accountUrl?: string
  /** Bearer token of the account service's internal routes. Never logged. */
  readonly accountToken?: string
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

  const ticketSecret = text(env.ACCOUNT_TICKET_SECRET)
  if (ticketSecret !== undefined && ticketSecret.length < MIN_TICKET_SECRET_LENGTH) {
    throw new ConfigError(`ACCOUNT_TICKET_SECRET must be at least ${MIN_TICKET_SECRET_LENGTH} characters`)
  }

  const rawAccountUrl = text(env.ACCOUNT_INTERNAL_URL)
  let accountUrl: string | undefined
  if (rawAccountUrl !== undefined) {
    try {
      const parsed = new URL(rawAccountUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol')
      accountUrl = rawAccountUrl.replace(/\/+$/, '')
    } catch {
      throw new ConfigError('ACCOUNT_INTERNAL_URL is not a valid http(s) URL')
    }
  }
  const accountToken = text(env.ACCOUNT_INTERNAL_TOKEN)

  return {
    port,
    hostname,
    dev,
    allowedOrigins: origins,
    dictionaryDir: text(env.DICTIONARY_DIR) ?? DEFAULT_DICTIONARY_DIR,
    ...(ticketSecret === undefined ? {} : { ticketSecret }),
    ...(accountUrl === undefined ? {} : { accountUrl }),
    ...(accountToken === undefined ? {} : { accountToken }),
  }
}
