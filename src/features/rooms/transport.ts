/**
 * The socket seam of the Rooms client. `RoomClient` talks to this interface
 * only, so the UI can run against the real WebSocket, a fake in-memory room
 * (`fake-transport.ts`, tests and offline UI work) or, if Cloudflare turns out
 * to be a problem, an SSE+POST adapter (plan 5.2).
 */

export interface RoomSocketHandlers {
  onOpen(): void
  /** One JSON text frame from the server. */
  onMessage(frame: string): void
  /** The connection ended (closed by either side, or failed to open). */
  onClose(): void
}

export interface RoomSocket {
  send(frame: string): void
  close(): void
}

export interface RoomTransport {
  connect(code: string, handlers: RoomSocketHandlers): RoomSocket
}

/** Same-origin WebSocket: `wss://<host>/api/rooms/<code>/ws` (dev: proxied by Vite). */
export const webSocketTransport: RoomTransport = {
  connect(code, handlers) {
    const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(
      `${scheme}//${window.location.host}/api/rooms/${encodeURIComponent(code)}/ws`,
    )
    socket.addEventListener('open', () => handlers.onOpen())
    socket.addEventListener('message', (event: MessageEvent) => {
      if (typeof event.data === 'string') handlers.onMessage(event.data)
    })
    socket.addEventListener('close', () => handlers.onClose())
    return {
      send: (frame) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(frame)
      },
      close: () => {
        try {
          socket.close()
        } catch {
          // Already closed.
        }
      },
    }
  },
}
