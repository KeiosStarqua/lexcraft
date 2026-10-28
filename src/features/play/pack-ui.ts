import type { ComponentType } from 'react'
import type { Board, MoveEvent, PackEnv, PackId, SessionSetup } from '@/core'
import type { BoardTiles, BoardView } from '@/shared/board'

/** What the generic play shell reads from any pack's UI session. */
export interface PackSessionStatus {
  readonly board: Board
  /** Letters on the board, for the board's accessible label. */
  readonly placed: number
  /** Plain-language reason the last action failed. */
  readonly error: string | null
  /** Summary of the last committed move. */
  readonly lastMove: string | null
  /** True while a "pass the device" screen hides the next player's rack. */
  readonly handoff: boolean
  readonly finished: boolean
}

export interface PackUiProps<S, A> {
  readonly session: S
  readonly dispatch: (action: A) => void
}

/**
 * React binding of a rule pack (`features/play`). The core `RulePack` holds
 * the rules; this holds the screens and the pure session reducer that stages
 * input (selected rack letters, pending tiles, a crossword cursor) around it.
 * `S` is the pack's UI session, `A` its action union.
 */
export interface PackUi<S = unknown, A = unknown> {
  readonly id: PackId
  createSession(setup: SessionSetup, env: PackEnv): S
  /** Pure; wraps `RulePack.applyMove` and holds staging only. Return the same session for a no-op. */
  readonly reducer: (session: S, action: A) => S
  status(session: S): PackSessionStatus
  /** Static cells, labels and highlights for Phaser. Return the same object while it does not change. */
  boardView(session: S): BoardView
  boardTiles(session: S): BoardTiles
  /** Tap routing; `null` ignores the tap. */
  onCellTap(session: S, x: number, y: number): A | null
  /** Plain-language summary of a move's events (`players` resolves seat indexes to names). */
  messages(events: readonly MoveEvent[], players: readonly { readonly name: string }[]): string
  /** Scores, clue bar or checks (the top of the screen). */
  readonly Hud: ComponentType<{ readonly session: S }>
  /** Rack and turn buttons, or keyboard and check/reveal; also the game-over panel. */
  readonly Controls: ComponentType<PackUiProps<S, A>>
  /** Secret-rack hand-off screen, shown while `status(session).handoff`. */
  readonly Handoff?: ComponentType<PackUiProps<S, A>>
}

/** A pack UI with its type parameters erased, for the registry and the shell. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyPackUi = PackUi<any, any>
