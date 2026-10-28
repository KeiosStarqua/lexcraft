import { drawLetters, RACK_SIZE, removeLetters, shuffle, type Letter } from '../../tiles'
import {
  actionError,
  analyzePlacement,
  type ActionError,
  type Placement,
} from './place'
import type { ScoredWord } from './score'
import type { GameState } from './state'

export type ActionResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: ActionError }

export type PlaceResult =
  | {
      readonly ok: true
      readonly state: GameState
      readonly words: readonly ScoredWord[]
      readonly score: number
    }
  | { readonly ok: false; readonly error: ActionError }

const gameOver = (): { ok: false; error: ActionError } => ({
  ok: false,
  error: actionError('game-over', 'The game is over'),
})

function withRack(state: GameState, rack: readonly Letter[]): (readonly Letter[])[] {
  return state.racks.map((existing, index) => (index === state.currentPlayerIndex ? rack : existing))
}

function nextPlayerIndex(state: GameState): number {
  return (state.currentPlayerIndex + 1) % state.players.length
}

/** Marks the game finished; the highest score wins (ties share the win). */
function finish(state: GameState): GameState {
  const best = Math.max(...state.players.map((player) => player.score))
  return {
    ...state,
    status: 'finished',
    winners: state.players.filter((player) => player.score === best).map((player) => player.id),
  }
}

/**
 * Place letters. Valid plays score, the rack is refilled to 7 from the bag,
 * and the turn passes on. The game ends if the player's rack and the bag are
 * both empty afterwards.
 */
export function placeMove(state: GameState, placements: readonly Placement[]): PlaceResult {
  if (state.status !== 'in-progress') return gameOver()
  const result = analyzePlacement(state, placements)
  if (!result.ok) return result
  const { analysis } = result

  const draw = drawLetters(state.bag, RACK_SIZE - analysis.rack.length)
  const rack = [...analysis.rack, ...draw.drawn]
  const next: GameState = {
    ...state,
    letters: analysis.letters,
    bag: draw.bag,
    racks: withRack(state, rack),
    players: state.players.map((player, index) =>
      index === state.currentPlayerIndex
        ? { ...player, score: player.score + analysis.score }
        : player,
    ),
    passStreak: 0,
  }
  const done = rack.length === 0 && draw.bag.length === 0
  return {
    ok: true,
    state: done ? finish(next) : { ...next, currentPlayerIndex: nextPlayerIndex(next) },
    words: analysis.words,
    score: analysis.score,
  }
}

/**
 * Swap one or more rack letters with the bag. Needs at least as many letters
 * in the bag as are being swapped. The new letters are drawn before the old
 * ones go back, so a swap never returns the same tile.
 */
export function exchangeTiles(state: GameState, letters: readonly Letter[]): ActionResult {
  if (state.status !== 'in-progress') return gameOver()
  if (letters.length === 0) {
    return { ok: false, error: actionError('no-tiles', 'Choose at least one letter to exchange') }
  }
  const given = letters.map((letter) => letter.normalize('NFC').toUpperCase())
  if (state.bag.length < given.length) {
    return {
      ok: false,
      error: actionError('bag-too-small', 'Not enough letters left in the bag to exchange'),
    }
  }
  const rest = removeLetters(state.racks[state.currentPlayerIndex] ?? [], given)
  if (!rest) {
    return { ok: false, error: actionError('letter-not-in-rack', 'You do not have those letters') }
  }
  const draw = drawLetters(state.bag, given.length)
  const bag = shuffle([...draw.bag, ...given], state.env.random)
  return {
    ok: true,
    state: {
      ...state,
      bag,
      racks: withRack(state, [...rest, ...draw.drawn]),
      passStreak: 0,
      currentPlayerIndex: nextPlayerIndex(state),
    },
  }
}

/**
 * Pass the turn. When every player has passed in a row (streak equals the
 * player count; one pass in a solo game) the game ends.
 */
export function passTurn(state: GameState): ActionResult {
  if (state.status !== 'in-progress') return gameOver()
  const next: GameState = { ...state, passStreak: state.passStreak + 1 }
  if (next.passStreak >= state.players.length) return { ok: true, state: finish(next) }
  return { ok: true, state: { ...next, currentPlayerIndex: nextPlayerIndex(next) } }
}
