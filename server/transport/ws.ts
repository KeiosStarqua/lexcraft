import type { Server, WebSocketHandler } from 'bun'
import { MAX_FRAME_BYTES } from '@/core'
import type { OriginPolicy } from '../http'
import type { RoomsService, Session } from '../rooms-service'

/**
 * The only file that knows the Bun WebSocket API. It maps a socket to the
 * transport-neutral `Connection` of `rooms-service` and enforces the
 * handshake rules (Origin check, room code shape). If Cloudflare turns out not
 * to pass WebSockets well, this is the file an SSE + POST adapter replaces.
 */

export interface WsData {
  readonly code: string
  session: Session | null
}

/** Idle limit in seconds. Clients ping every 25 s; Cloudflare's own limit is about 100 s. */
const IDLE_TIMEOUT_SECONDS = 120

export function createWsHandlers(service: RoomsService): WebSocketHandler<WsData> {
  return {
    maxPayloadLength: MAX_FRAME_BYTES, // larger frames close the socket (1009)
    idleTimeout: IDLE_TIMEOUT_SECONDS,
    sendPings: true,
    open(ws) {
      ws.data.session = service.open(ws.data.code, {
        send: (text) => {
          ws.send(text)
        },
        close: (code, reason) => ws.close(code, reason),
      })
    },
    message(ws, message) {
      if (ws.data.session) service.receive(ws.data.session, message)
    },
    close(ws) {
      if (ws.data.session) service.disconnect(ws.data.session)
    },
  }
}

/**
 * Handshake for `GET /api/rooms/<code>/ws`. Returns a `Response` to refuse, or
 * `undefined` once the socket is upgraded. An unknown (well-formed) code is
 * accepted and answered with a `room-not-found` frame, so the client can show
 * a message instead of a bare network error.
 */
export function upgradeToRoom(
  req: Request,
  server: Server<WsData>,
  route: { code: string; valid: boolean },
  origins: OriginPolicy,
): Response | undefined {
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 })
  if (!origins.allowsUpgrade(req.headers.get('origin'))) {
    return new Response('Origin not allowed', { status: 403 })
  }
  if (!route.valid) return new Response('Room not found', { status: 404 })
  if (server.upgrade(req, { data: { code: route.code, session: null } })) return undefined
  return new Response('Expected a WebSocket upgrade', { status: 426 })
}
