import {
  FRIENDLY_BET_SEATS,
  sanitizeRewardDescription,
  type AgreeMessage,
  type ChallengeInput,
  type ChallengeMode,
  type RoomErrorCode,
  type RoomView,
} from '@/core'
import type { Lang } from '@/features/account/lang'
import { copyFor, fill } from './copy'
import { DEFAULT_PRESET, presetsFor, type PresetId } from './presets'

/**
 * Pure logic of the Friendly / Friendly Bet client (plan 4.2, unit F3): the create form,
 * the lobby agree panel and the result reminder. It reads a `RoomView` and builds messages;
 * the server stays the authority (it re-validates everything) and nothing here is a rule.
 */

// ---------------------------------------------------------------- form

export interface ChallengeForm {
  readonly mode: ChallengeMode
  readonly preset: PresetId
  /** Free text, used when `preset === 'custom'`. */
  readonly custom: string
}

/** Plain Friendly is the default: nothing to fill in, nothing extra to tick. */
export const DEFAULT_FORM: ChallengeForm = { mode: 'friendly', preset: DEFAULT_PRESET, custom: '' }

/** The Friendly Bet needs exactly two seats (Q9). */
export const canOfferBet = (seats: number): boolean => seats === FRIENDLY_BET_SEATS

/** After the seat count changed: a Friendly Bet no longer fits, so the form falls back to plain Friendly. */
export function afterSeatsChanged(form: ChallengeForm, seats: number): ChallengeForm {
  return form.mode === 'friendly-bet' && !canOfferBet(seats) ? { ...form, mode: 'friendly' } : form
}

export type FormProblem = 'needs-two' | 'description-empty' | 'description-invalid' | 'age-required'

export type FormCheck =
  | { readonly ok: true; readonly challenge: ChallengeInput }
  | { readonly ok: false; readonly problem: FormProblem }

/** The description the form stands for: the preset text in `lang`, or the typed text. */
export function formDescription(form: ChallengeForm, lang: Lang): string {
  const preset = presetsFor(lang).find((option) => option.id === form.preset)
  return preset?.description ?? form.custom
}

/**
 * Turns the form into the `challenge` the server takes. Plain Friendly always passes (and
 * needs no age tick). A Friendly Bet needs two seats, a 1 to 80 character description (the
 * same sanitiser as the server) and, once per device, the 18+ affirmation.
 */
export function checkForm(
  form: ChallengeForm,
  context: { readonly seats: number; readonly ageAffirmed: boolean; readonly lang: Lang },
): FormCheck {
  if (form.mode === 'friendly') return { ok: true, challenge: { mode: 'friendly' } }
  if (!canOfferBet(context.seats)) return { ok: false, problem: 'needs-two' }
  const raw = formDescription(form, context.lang)
  if (raw.trim().length === 0) return { ok: false, problem: 'description-empty' }
  const cleaned = sanitizeRewardDescription(raw)
  if (!cleaned.ok) return { ok: false, problem: 'description-invalid' }
  if (!context.ageAffirmed) return { ok: false, problem: 'age-required' }
  return { ok: true, challenge: { mode: 'friendly-bet', description: cleaned.value } }
}

export function problemText(problem: FormProblem, lang: Lang): string {
  const copy = copyFor(lang)
  switch (problem) {
    case 'needs-two':
      return copy.problemNeedsTwo
    case 'description-empty':
      return copy.problemDescriptionEmpty
    case 'description-invalid':
      return copy.problemDescriptionInvalid
    case 'age-required':
      return copy.problemAgeRequired
  }
}

/** The host edit form starts from what the room already proposes (a known preset text selects that preset). */
export function formFromView(view: RoomView, lang: Lang): ChallengeForm {
  const challenge = view.challenge
  if (!challenge || challenge.mode !== 'friendly-bet' || challenge.description === null) return DEFAULT_FORM
  const known = presetsFor(lang).find((option) => option.description === challenge.description)
  return known
    ? { mode: 'friendly-bet', preset: known.id, custom: '' }
    : { mode: 'friendly-bet', preset: 'custom', custom: challenge.description }
}

// ---------------------------------------------------------------- age affirmation

/** Signed in: the profile remembers it; a guest: this device does. Either one is enough. */
export function isAgeAffirmed(known: { readonly stored: boolean; readonly profileAffirmedAt: number | null }): boolean {
  return known.stored || known.profileAffirmedAt !== null
}

/** The `agree` message, only with the 18+ tick (the server refuses without it). */
export function buildAgree(ageAffirmed: boolean): AgreeMessage | null {
  return ageAffirmed ? { type: 'agree', ageAffirmed: true } : null
}

// ---------------------------------------------------------------- lobby

export interface AgreementRow {
  readonly seat: number
  readonly nickname: string
  readonly agreed: boolean
  readonly isHost: boolean
  readonly isMe: boolean
  /** Text for the row (not colour alone). */
  readonly label: string
}

/** Seats in order with their agreed state. A view from before F1 (no `challenge`) is plain Friendly. */
export function agreementRows(view: RoomView, lang: Lang): AgreementRow[] {
  const copy = copyFor(lang)
  const agreed = view.challenge?.agreed ?? []
  return [...view.players]
    .sort((a, b) => a.seat - b.seat)
    .map((player) => {
      const isHost = player.seat === view.host
      const done = agreed[player.seat] === true
      return {
        seat: player.seat,
        nickname: player.nickname,
        agreed: done,
        isHost,
        isMe: player.seat === view.mySeat,
        label: done ? (isHost ? copy.seatProposed : copy.seatAgreed) : copy.seatWaiting,
      }
    })
}

export const isBet = (view: RoomView): boolean => view.challenge?.mode === 'friendly-bet'

/** Nicknames of the seats that have not agreed yet (host excluded: the proposal counts). */
export function waitingNames(view: RoomView): string[] {
  return agreementRows(view, 'en')
    .filter((row) => !row.agreed)
    .map((row) => row.nickname)
}

/** Why Start is off because of the agreement, or `null` (plain Friendly, or everyone agreed). */
export function startBlockReason(view: RoomView, lang: Lang): string | null {
  if (!isBet(view) || view.challenge?.allAgreed !== false) return null
  return fill(copyFor(lang).startBlocked, { names: joinNames(waitingNames(view), lang) })
}

/** What the viewer's lobby panel offers. */
export type AgreeState = 'none' | 'proposer' | 'agreed' | 'must-agree'

export function agreeState(view: RoomView): AgreeState {
  if (!isBet(view)) return 'none'
  if (view.mySeat === view.host) return 'proposer'
  return view.challenge?.agreed[view.mySeat] === true ? 'agreed' : 'must-agree'
}

export function joinNames(names: readonly string[], lang: Lang): string {
  const and = lang === 'vi' ? ' và ' : ' and '
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`
}

// ---------------------------------------------------------------- result

/**
 * The line shown after a Friendly Bet game ended (plan 4.2). One winner: "{loser} mời
 * {winner}: {description}"; a tie: nobody treats; End game or expiry: the agreement does
 * not apply. `null` for plain Friendly and while the game is still being played. The
 * screen never asks whether the treat happened.
 */
export function rewardReminder(view: RoomView, lang: Lang): string | null {
  const challenge = view.challenge
  if (!challenge || challenge.mode !== 'friendly-bet' || challenge.outcome === null) return null
  const copy = copyFor(lang)
  switch (challenge.outcome.result) {
    case 'tie':
      return copy.reminderTie
    case 'no_winner':
      return copy.reminderNoWinner
    case 'decided': {
      const { winner, loser } = challenge.outcome
      const winnerName = view.players.find((player) => player.seat === winner)?.nickname
      const loserName = view.players.find((player) => player.seat === loser)?.nickname
      if (winnerName === undefined || loserName === undefined || challenge.description === null) return null
      return fill(copy.reminderDecided, { loser: loserName, winner: winnerName, description: challenge.description })
    }
  }
}

// ---------------------------------------------------------------- server answers

/** Plain-language text for the challenge error codes; `null` for any other code (the server message is used). */
export function challengeErrorText(code: RoomErrorCode | 'offline', lang: Lang): string | null {
  const copy = copyFor(lang)
  switch (code) {
    case 'challenge-invalid':
      return copy.errorInvalid
    case 'challenge-not-agreed':
      return copy.errorNotAgreed
    default:
      return null
  }
}
