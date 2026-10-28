import type { Board } from '../board'
import type { CellTypeRegistry } from '../cells'
import type { Dictionary, LanguageCode } from '../dictionary'
import type { Random } from '../tiles'
import type { PackId } from './pack-id'

/** Same shape as the existing `PlayerSetup`. */
export interface PlayerSpec {
  readonly name: string
}

/** Declared per pack. */
export interface PlayerRange {
  readonly min: number
  readonly max: number
}

export interface SessionSetup {
  readonly pack: PackId
  readonly players: readonly PlayerSpec[]
  /** Dictionary / alphabet languages. */
  readonly languages: readonly LanguageCode[]
  readonly board: Board
  /** Validated by the pack (`RulePack.parseConfig`). */
  readonly config: unknown
  /** Pack-owned payload, e.g. a crossword puzzle. */
  readonly data?: unknown
  /** Optional RNG seed so a session can be replayed or restored. */
  readonly seed?: number
}

/** Injected collaborators; never game data and never serialized. */
export interface PackEnv {
  readonly dictionary: Dictionary
  readonly cellTypes: CellTypeRegistry
  readonly random: Random
}

export interface EnvelopePlayer {
  readonly id: number
  readonly name: string
  readonly score: number
}

/**
 * What a pack returns from `createState` and takes in `applyMove`. The UI and
 * generic code read scores, current player, status and winners here;
 * everything else is behind `pack`.
 */
export interface SessionEnvelope<S> {
  readonly setup: SessionSetup
  readonly players: readonly EnvelopePlayer[]
  readonly currentPlayerIndex: number
  readonly status: 'in-progress' | 'finished'
  /** Empty until finished. */
  readonly winners: readonly number[]
  /** Monotonically increasing move counter. */
  readonly turn: number
  /**
   * Pack-specific state (racks/bag/passStreak, or entries/checks). By
   * convention it carries the injected `PackEnv` (`HasPackEnv`), so
   * `applyMove(state, move)` needs no extra argument; `serialize` drops it.
   */
  readonly pack: S
}
