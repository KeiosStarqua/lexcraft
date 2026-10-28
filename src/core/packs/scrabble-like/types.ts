import type { SessionEnvelope } from '../../schema/session'
import type { Tile } from '../../schema/tile'
import type { HasPackEnv } from '../types'
import type { ScrabbleLikeConfig } from './config'
import type { TilePlacement, TileRef } from './play'

/** How the game ended, with the rack adjustment of every player (plan 5.3, Q8). */
export interface EndReport {
  /** `rack-out`: a player emptied their rack with an empty bag. `passes`: the scoreless-turn limit was reached. */
  readonly reason: 'rack-out' | 'passes'
  readonly adjustments: readonly {
    readonly player: number
    /** Points left on the player's rack. */
    readonly remaining: number
    /** Change to the score (0 with `endAdjustment: 'none'`). */
    readonly delta: number
  }[]
}

export interface ScrabbleLikePackState extends HasPackEnv {
  /** Parsed settings (derived from `setup.config`, not saved twice). */
  readonly config: ScrabbleLikeConfig
  /** Row-major tiles on the board (`null` = empty), same indexing as `board.cells`. */
  readonly letters: readonly (Tile | null)[]
  /** Shared bag; tiles are drawn from the end. */
  readonly bag: readonly Tile[]
  /** One rack per player, indexed like `players`. */
  readonly racks: readonly (readonly Tile[])[]
  /** Consecutive scoreless turns (pass or exchange) since the last play. */
  readonly scorelessStreak: number
  /** Set when the game is finished. */
  readonly endReport: EndReport | null
}

export type ScrabbleLikeMove =
  | { readonly kind: 'place'; readonly placements: readonly TilePlacement[] }
  | { readonly kind: 'exchange'; readonly tiles: readonly TileRef[] }
  | { readonly kind: 'pass' }

export type ScrabbleLikeSession = SessionEnvelope<ScrabbleLikePackState>
