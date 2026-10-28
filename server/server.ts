import type { Random } from '@/core'
import { createAccountClient, type MatchRecorder } from './account-client'
import type { ServerConfig } from './config'
import { createDictionaryStore, createFsWordListSource, type DictionaryStore } from './dictionaries'
import { createOriginPolicy, handleApi, notFound, wsRouteCode } from './http'
import { createConsoleLogger, type Logger } from './logger'
import { createCsprngRandom } from './random'
import { createRoomEngine } from './room-engine'
import { createRoomsService, type RoomsService, type ServiceLimits } from './rooms-service'
import { createTicketVerifier, type TicketVerifier } from './ticket-verifier'
import { createWsHandlers, upgradeToRoom, type WsData } from './transport/ws'

/**
 * Composition root: HTTP + WebSocket shell around the rooms service. Tests
 * start it on an ephemeral port with injected dictionaries and a seeded
 * `Random`; `main.ts` starts it from the environment with a CSPRNG.
 */

export const SWEEP_INTERVAL_MS = 60_000

export interface ServerDeps {
  /** Defaults to the fs word lists of `config.dictionaryDir`. */
  readonly dictionaries?: DictionaryStore
  /** Room codes, ids and seat tokens. Defaults to the CSPRNG; seed it only in tests. */
  readonly tokenRandom?: Random
  /** Bag shuffles. Defaults to the CSPRNG. */
  readonly gameRandom?: Random
  readonly now?: () => number
  readonly logger?: Logger
  readonly limits?: Partial<ServiceLimits>
  /** Ticket verifier. Defaults to one built from `config.ticketSecret`, or none when it is unset (guest joins only). */
  readonly tickets?: TicketVerifier
  /**
   * Match-record poster (plan unit F2). Defaults to one built from `config.accountUrl` and
   * `config.accountToken`, or none when either is unset (nothing is posted).
   */
  readonly records?: MatchRecorder
  /** Sweep period; defaults to one minute. */
  readonly sweepIntervalMs?: number
}

export interface RunningServer {
  readonly port: number
  readonly url: string
  readonly service: RoomsService
  stop(): Promise<void>
}

export function startRoomsServer(config: ServerConfig, deps: ServerDeps = {}): RunningServer {
  const dictionaries = deps.dictionaries ?? createDictionaryStore(createFsWordListSource(config.dictionaryDir))
  const tokenRandom = deps.tokenRandom ?? createCsprngRandom()
  const gameRandom = deps.gameRandom ?? createCsprngRandom()
  const logger = deps.logger ?? createConsoleLogger(deps.now)
  const records =
    deps.records ??
    (config.accountUrl !== undefined && config.accountToken !== undefined
      ? createAccountClient({ url: config.accountUrl, token: config.accountToken, logger })
      : undefined)
  const service = createRoomsService({
    engine: createRoomEngine({ dictionaries, random: gameRandom }),
    dictionaries,
    random: tokenRandom,
    now: deps.now,
    logger,
    records,
    limits: deps.limits,
    tickets:
      deps.tickets ??
      (config.ticketSecret === undefined ? undefined : createTicketVerifier(config.ticketSecret, deps.now)),
  })
  const origins = createOriginPolicy(config.allowedOrigins, config.dev)

  const server = Bun.serve<WsData>({
    port: config.port,
    hostname: config.hostname,
    async fetch(req, srv) {
      const url = new URL(req.url)
      // Behind Caddy + Cloudflare only CF-Connecting-IP carries the real client.
      const clientKey = req.headers.get('cf-connecting-ip') ?? srv.requestIP(req)?.address ?? 'unknown'

      const wsRoute = wsRouteCode(url.pathname)
      if (wsRoute) return upgradeToRoom(req, srv, wsRoute, origins)

      return (await handleApi(req, clientKey, { service, origins })) ?? notFound()
    },
    websocket: createWsHandlers(service),
  })

  const sweepTimer = setInterval(() => service.sweep(), deps.sweepIntervalMs ?? SWEEP_INTERVAL_MS)
  sweepTimer.unref?.()

  const port = server.port ?? config.port
  return {
    port,
    url: `http://${server.hostname}:${port}`,
    service,
    async stop() {
      clearInterval(sweepTimer)
      records?.stop()
      service.closeAll()
      await server.stop(true)
    },
  }
}
