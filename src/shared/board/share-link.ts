/**
 * Share links carry the board in the URL hash, `/editor#board=<payload>`, where
 * the payload is `encodeBoardShare` text. A hash is never sent to a server, so
 * links work for any static host and offline. Browsers handle URLs of several
 * thousand characters; the payload is at most about 320, so length is not a limit.
 */
export const BOARD_HASH_KEY = 'board'

/** Hash value for the router (no leading `#`): `board=<payload>`. */
export function boardHash(payload: string): string {
  return `${BOARD_HASH_KEY}=${payload}`
}

/** Absolute editor link that opens the board. `origin` is e.g. `https://lexcraft.openfarmgroup.com`. */
export function buildEditorShareUrl(origin: string, payload: string): string {
  return `${origin.replace(/\/+$/, '')}/editor#${boardHash(payload)}`
}

/** Reads the payload from `#board=...` (with or without the leading `#`); `null` when absent. */
export function readBoardHash(hash: string): string | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  const payload = params.get(BOARD_HASH_KEY)
  return payload === null || payload === '' ? null : payload
}
