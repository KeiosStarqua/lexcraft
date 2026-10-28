import { useEffect, useState, useSyncExternalStore } from 'react'
import { createRoomClient, type ClientSnapshot, type RoomClient, type TicketSource } from './room-client'
import { getRoomsStorage, type RoomsStorage } from './storage'
import { webSocketTransport, type RoomTransport } from './transport'

interface UseRoomConnectionOptions {
  code: string
  nickname: string
  /** Defaults to the real WebSocket; tests and offline UI work inject a fake. */
  transport?: RoomTransport
  storage?: RoomsStorage
  /** Signed-in identity: asks for a room ticket before a new seat is taken. Omit for a guest-only connection. */
  ticketSource?: TicketSource
}

/**
 * Connects to a room for as long as the component is mounted: joins with the
 * stored token, heartbeats, reconnects with backoff. Reconnects at once when the
 * device comes back online or the tab becomes visible again.
 */
export function useRoomConnection({
  code,
  nickname,
  transport = webSocketTransport,
  storage = getRoomsStorage(),
  ticketSource,
}: UseRoomConnectionOptions): { client: RoomClient; snapshot: ClientSnapshot } {
  const [client] = useState(() => createRoomClient({ code, nickname, transport, storage, ...(ticketSource ? { ticketSource } : {}) }))

  useEffect(() => {
    client.start()
    const onOnline = () => client.retryNow()
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      client.retryNow()
      client.probe()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      client.dispose()
    }
  }, [client])

  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot)
  return { client, snapshot }
}
