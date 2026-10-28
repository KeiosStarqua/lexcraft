/**
 * Environment of the account service (plan `docs/plans/2026-10-28-beer-house-phase1.md`
 * 3.5, 3.6). Only the variables in `account/.env.example` are read. Secrets
 * come from the host env file in production; nothing here logs them.
 */

export const DEFAULT_PORT = 3022
export const DEFAULT_SITE_ORIGIN = 'https://lexcraft.openfarmgroup.com'
export const DEFAULT_DEV_ORIGIN = 'http://localhost:3000'
export const DEFAULT_DATA_DIR = '/data'
export const DEFAULT_DEV_DATA_DIR = '.data/account'
export const DEFAULT_AVATAR_DAILY_CAP = 150
/** A variable, not a constant: provider model names get retired (research 2026-10-28). */
export const DEFAULT_AVATAR_MODEL = 'gemini-nano-banana-2.1'
/** Better Auth refuses a secret shorter than this in production; so do we. */
export const MIN_SECRET_LENGTH = 32
/** Session lifetime and refresh period (plan 4.1). */
export const SESSION_TTL_SEC = 90 * 24 * 60 * 60
export const SESSION_REFRESH_SEC = 24 * 60 * 60

/** `fake` is the dev-only procedural stand-in (needs `LEXCRAFT_DEV=1`). */
export type AvatarProvider = 'gemini' | 'off' | 'fake'

export interface ServiceConfig {
  readonly port: number
  readonly hostname: string
  /** `LEXCRAFT_DEV=1`: registers the dev session route; requires loopback (3.6). */
  readonly dev: boolean
  /** Exact origins allowed to POST and trusted by Better Auth. */
  readonly allowedOrigins: readonly string[]
  /** Public URL of the site, the base of the OAuth redirect URI. */
  readonly betterAuthUrl: string
  readonly betterAuthSecret: string
  readonly googleClientId: string | null
  readonly googleClientSecret: string | null
  /** Signs room tickets (shared with the rooms server). `null`: tickets are unavailable. */
  readonly ticketSecret: string | null
  /** Bearer token of `/api/account/internal/*`. `null`: those routes always answer 401. */
  readonly internalToken: string | null
  /** Folder of the SQLite file (`account.db`) and the `backups/` snapshots. */
  readonly dataDir: string
  readonly avatarProvider: AvatarProvider
  readonly avatarModel: string
  readonly avatarDailyCap: number
  readonly geminiApiKey: string | null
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

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

export const isLoopbackHost = (hostname: string): boolean => LOOPBACK_HOSTS.has(hostname.trim().toLowerCase())

function parseUrlOrigin(name: string, value: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ConfigError(`${name} is not a valid URL`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ConfigError(`${name} must be http or https`)
  return url
}

/** Refuses a dev configuration that could expose the dev session route (plan 3.6). Also called by the server. */
export function assertDevSafe(config: Pick<ServiceConfig, 'dev' | 'betterAuthUrl' | 'hostname'>): void {
  if (!config.dev) return
  if (!isLoopbackHost(new URL(config.betterAuthUrl).hostname)) {
    throw new ConfigError('LEXCRAFT_DEV=1 needs a loopback BETTER_AUTH_URL (localhost or 127.0.0.1)')
  }
  if (!isLoopbackHost(config.hostname)) throw new ConfigError('LEXCRAFT_DEV=1 needs a loopback HOST (127.0.0.1)')
}

function secret(name: string, value: string | undefined): string | null {
  const v = text(value)
  if (v === undefined) return null
  if (v.length < MIN_SECRET_LENGTH) throw new ConfigError(`${name} must be at least ${MIN_SECRET_LENGTH} characters`)
  return v
}

export function loadConfig(env: Env): ServiceConfig {
  const dev = text(env.LEXCRAFT_DEV) === '1'

  const rawPort = text(env.PORT)
  const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort)
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new ConfigError(`PORT is not valid: ${rawPort}`)

  const hostname = text(env.HOST) ?? (dev ? '127.0.0.1' : '0.0.0.0')

  const origins = (text(env.ALLOWED_ORIGINS) ?? DEFAULT_SITE_ORIGIN)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin !== '')
  for (const origin of origins) {
    if (!/^https?:\/\/[^/\s]+$/.test(origin)) throw new ConfigError(`ALLOWED_ORIGINS has an invalid origin: ${origin}`)
  }

  const rawUrl = text(env.BETTER_AUTH_URL) ?? (dev ? DEFAULT_DEV_ORIGIN : DEFAULT_SITE_ORIGIN)
  const betterAuthUrl = parseUrlOrigin('BETTER_AUTH_URL', rawUrl).origin

  let betterAuthSecret = secret('BETTER_AUTH_SECRET', env.BETTER_AUTH_SECRET)
  if (betterAuthSecret === null) {
    if (!dev) throw new ConfigError('BETTER_AUTH_SECRET is required')
    betterAuthSecret = 'lexcraft-dev-only-secret-not-for-production-use'
  }

  const googleClientId = text(env.GOOGLE_CLIENT_ID) ?? null
  const googleClientSecret = text(env.GOOGLE_CLIENT_SECRET) ?? null
  if ((googleClientId === null) !== (googleClientSecret === null)) {
    throw new ConfigError('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither')
  }

  const rawProvider = text(env.AVATAR_PROVIDER) ?? 'off'
  if (rawProvider !== 'gemini' && rawProvider !== 'off' && rawProvider !== 'fake') throw new ConfigError(`AVATAR_PROVIDER is not valid: ${rawProvider}`)
  if (rawProvider === 'fake' && !dev) throw new ConfigError('AVATAR_PROVIDER=fake needs LEXCRAFT_DEV=1')
  const rawCap = text(env.AVATAR_DAILY_CAP)
  const avatarDailyCap = rawCap === undefined ? DEFAULT_AVATAR_DAILY_CAP : Number(rawCap)
  if (!Number.isInteger(avatarDailyCap) || avatarDailyCap < 0) throw new ConfigError(`AVATAR_DAILY_CAP is not valid: ${rawCap}`)

  const config: ServiceConfig = {
    port,
    hostname,
    dev,
    allowedOrigins: origins,
    betterAuthUrl,
    betterAuthSecret,
    googleClientId,
    googleClientSecret,
    ticketSecret: secret('ACCOUNT_TICKET_SECRET', env.ACCOUNT_TICKET_SECRET),
    internalToken: secret('ACCOUNT_INTERNAL_TOKEN', env.ACCOUNT_INTERNAL_TOKEN),
    dataDir: text(env.DATA_DIR) ?? (dev ? DEFAULT_DEV_DATA_DIR : DEFAULT_DATA_DIR),
    avatarProvider: rawProvider,
    avatarModel: text(env.AVATAR_MODEL) ?? DEFAULT_AVATAR_MODEL,
    avatarDailyCap,
    geminiApiKey: text(env.GEMINI_API_KEY) ?? null,
  }
  assertDevSafe(config)
  return config
}

/** Google sign-in is offered only when both credentials are set. */
export const googleEnabled = (config: Pick<ServiceConfig, 'googleClientId' | 'googleClientSecret'>): boolean =>
  config.googleClientId !== null && config.googleClientSecret !== null
