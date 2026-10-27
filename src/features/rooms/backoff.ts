/** Reconnect schedule (plan 5.3): 1 s, 2 s, 4 s, then up to 10 s. */
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 10_000] as const

/** Delay before reconnect attempt number `attempt` (0 = first retry). */
export function reconnectDelay(attempt: number): number {
  const index = Math.min(Math.max(0, Math.floor(attempt)), RECONNECT_DELAYS_MS.length - 1)
  return RECONNECT_DELAYS_MS[index] as number
}

/** Heartbeat `ping` interval; keeps Cloudflare's idle timeout from closing a quiet socket. */
export const HEARTBEAT_MS = 25_000
/** No frame at all for this long (several heartbeats) means the socket is dead. */
export const STALE_AFTER_MS = 70_000
/** After the tab comes back, the socket has this long to answer a probe ping. */
export const PROBE_MS = 6000
/** A server error stays on screen this long. */
export const ERROR_SHOWN_MS = 7000
