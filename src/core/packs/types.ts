import type { CellTypeRegistry } from '../cells'
import type { Dictionary, LanguageCode } from '../dictionary'
import type { Random } from '../tiles'
import type { MoveError, MoveEvent, MoveKind, ScoreBreakdown } from '../schema/events'
import type { PackId } from '../schema/pack-id'
import type { Result } from '../schema/result'
import type { PackEnv, PlayerRange, SessionEnvelope, SessionSetup } from '../schema/session'

export type { PackEnv } from '../schema/session'
export type { Random, CellTypeRegistry, Dictionary }

/** Every pack state carries the injected collaborators (never serialized). */
export interface HasPackEnv {
  readonly env: PackEnv
}

export interface PackCapabilities {
  /** UI name: "Lexcraft", "Crossword", and the Scrabble-like label (plan Q3). */
  readonly label: string
  /** One-line description for the mode picker. */
  readonly summary: string
  readonly players: PlayerRange
  readonly languages: 'player-chosen' | 'puzzle-defined'
  /** Crossword: a puzzle defines the board. */
  readonly board: 'editable' | 'preset-only'
  /** Crossword: built-in sample puzzles; Scrabble-like: its premium layout(s). */
  readonly boardPresets: readonly { readonly id: string; readonly label: string }[]
  readonly features: {
    readonly rack: boolean
    readonly bag: boolean
    readonly exchange: boolean
    readonly pass: boolean
    readonly clues: boolean
    readonly check: boolean
    readonly reveal: boolean
    readonly letterValues: boolean
    readonly blanks: boolean
    /** True when racks are secret (pass-and-play). */
    readonly handoffScreen: boolean
  }
}

/** Whether (and in which languages) a game needs a word list. */
export interface DictionaryNeeds {
  readonly mode: 'none' | 'validate-words'
  /** Alphabet / keyboard languages, also when no words are validated. */
  readonly languages: readonly LanguageCode[]
}

export type MoveCheck = { readonly ok: true } | { readonly ok: false; readonly error: MoveError }

export type MoveOutcome<S> =
  | {
      readonly ok: true
      readonly state: SessionEnvelope<S>
      readonly events: readonly MoveEvent[]
      readonly score: number
    }
  | { readonly ok: false; readonly error: MoveError }

/**
 * A game as a pluggable rule set on the shared board/session schema.
 *
 * Contract (every pack): pure and immutable (`applyMove` never mutates its
 * input; illegal moves return `{ ok: false }` and never throw; `createState`
 * may throw on an invalid setup); randomness only through `env.random`; word
 * validity only through the injected `Dictionary`; cell behavior only through
 * the injected `CellTypeRegistry`; `deserialize(serialize(s))` is deep-equal
 * to `s`; user input never makes `deserialize` throw.
 *
 * Declared with method syntax so a concrete pack is assignable to `AnyRulePack`.
 */
export interface RulePack<Config, PackState extends HasPackEnv, Move> {
  readonly id: PackId
  /** Bumped when the saved-state shape changes. */
  readonly version: number
  readonly capabilities: PackCapabilities
  /** `'free'` = no per-player turns (Crossword). */
  readonly turnFlow: 'sequential' | 'free'

  // setup
  defaultConfig(): Config
  parseConfig(input: unknown): Result<Config>
  /** Human-readable problems; `[]` = playable. */
  validateSetup(setup: SessionSetup, config: Config): string[]
  dictionaryNeeds(config: Config, setup: SessionSetup): DictionaryNeeds

  // lifecycle
  createState(setup: SessionSetup, env: PackEnv): SessionEnvelope<PackState>

  // turn flow + rules
  /** Pure check, no state change. */
  validateMove(s: SessionEnvelope<PackState>, move: Move): MoveCheck
  applyMove(s: SessionEnvelope<PackState>, move: Move): MoveOutcome<PackState>
  /** Preview for the UI; `null` if the move is not scored. */
  scoreMove(s: SessionEnvelope<PackState>, move: Move): ScoreBreakdown | null
  /** Drives which buttons the UI shows. */
  legalMoveKinds(s: SessionEnvelope<PackState>): MoveKind[]
  /** End-of-game check; `applyMove` sets status / winners with it. */
  isFinished(s: SessionEnvelope<PackState>): boolean

  // persistence
  serialize(s: SessionEnvelope<PackState>): unknown
  deserialize(json: unknown, env: PackEnv): Result<SessionEnvelope<PackState>>
}

/** A pack with its type parameters erased, for the registry and generic code. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRulePack = RulePack<any, any, any>
