/** Room limits and defaults (plan sections 3, 4; `DESIGN.md` Q2–Q4). */

export const ROOM_CODE_LENGTH = 4
/** No I, L, O, 0, 1. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export const TOKEN_LENGTH = 24

export const MIN_ROOM_PLAYERS = 2
export const MAX_ROOM_PLAYERS = 4
export const DEFAULT_ROOM_PLAYERS = 2

/** Q2 (Locked): Vietnamese is the default room language; English stays selectable. */
export const DEFAULT_ROOM_LANGUAGES: readonly string[] = ['vi']

export const DEFAULT_VENUE = 'open'
export const VENUE_PATTERN = /^[a-z0-9-]{1,32}$/
export const TABLE_PATTERN = /^[A-Za-z0-9-]{1,8}$/

export const MAX_NICKNAME_LENGTH = 16

/** Hard cap of live (lobby or playing) rooms. */
export const MAX_LIVE_ROOMS = 200
export const MAX_LISTED_ROOMS = 20

const MINUTE = 60_000
/** Lobby with no change for this long expires. */
export const LOBBY_IDLE_MS = 30 * MINUTE
/** Playing room with nobody connected for this long expires. */
export const PLAYING_ABANDONED_MS = 120 * MINUTE
/** Finished or closed rooms are removed after this long. */
export const ENDED_KEEP_MS = 10 * MINUTE
/** Q3 (Locked): after this long disconnected, the others may End game. */
export const END_GAME_AFTER_MS = 5 * MINUTE

/** Wire limits (plan 4.2). */
export const MAX_FRAME_BYTES = 8 * 1024
