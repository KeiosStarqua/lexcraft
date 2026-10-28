import { describe, expect, test } from 'bun:test'
import { createSeededRandom, MAX_REWARD_DESCRIPTION_LENGTH, viewFor, type Room, type RoomOutcome } from '@/core'
import { createFakeRoomServer } from '../fake-transport'
import { createRoomClient, type RoomClient, type Timers } from '../room-client'
import { createMemoryStore, createRoomsStorage, type RoomsStorage } from '../storage'
import { challengeCopy, copyFor } from './copy'
import {
  afterSeatsChanged,
  agreeState,
  agreementRows,
  buildAgree,
  canOfferBet,
  challengeErrorText,
  checkForm,
  DEFAULT_FORM,
  formFromView,
  isAgeAffirmed,
  problemText,
  rewardReminder,
  startBlockReason,
  type ChallengeForm,
} from './logic'
import { PRESET_IDS, presetsFor } from './presets'

const LANGS = ['vi', 'en'] as const
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// ---------------------------------------------------------------- fixtures

const bet = (description: string, over: Partial<ChallengeForm> = {}): ChallengeForm => ({
  mode: 'friendly-bet',
  preset: 'custom',
  custom: description,
  ...over,
})

/** A `RoomView` of a 2-seat Friendly Bet room, built by the real core so the shape cannot drift. */
function betView(options: { outcome?: RoomOutcome | null; agreedSeat1?: boolean; status?: Room['status'] } = {}) {
  const server = createFakeRoomServer()
  const code = server.createRoom({ challenge: { mode: 'friendly-bet', description: 'một ly bia' } })
  const room = server.room(code) as Room
  const players = [
    { seat: 0, nickname: 'An', token: 't0', userId: null, avatar: null, connected: true, disconnectedAt: null, joinedAt: 1, agreedAt: null },
    { seat: 1, nickname: 'Bình', token: 't1', userId: null, avatar: null, connected: true, disconnectedAt: null, joinedAt: 2, agreedAt: options.agreedSeat1 ? 5 : null },
  ]
  const shaped: Room = { ...room, players, status: options.status ?? 'lobby', outcome: options.outcome ?? null }
  return (seat: number) => viewFor(shaped, seat)
}

const outcome = (over: Partial<RoomOutcome>): RoomOutcome => ({
  reason: 'completed',
  result: 'decided',
  winner: 0,
  loser: 1,
  scores: [10, 3],
  winners: [0],
  ...over,
})

// ---------------------------------------------------------------- presets and form

describe('presets', () => {
  test('order and equal prominence: beer, tea/soft drink, snack, free text', () => {
    expect([...PRESET_IDS]).toEqual(['beer', 'soft-drink', 'snack', 'custom'])
    for (const lang of LANGS) expect(presetsFor(lang).map((option) => option.id)).toEqual([...PRESET_IDS])
  })

  test('vi presets carry the agreed sentences and short stored descriptions', () => {
    const vi = presetsFor('vi')
    expect(vi.map((option) => option.label)).toEqual([
      'Người thua mời người thắng một ly bia',
      'Người thua mời người thắng một ly trà/nước',
      'Người thua mời người thắng một món ăn nhẹ',
      'Tự nhập',
    ])
    expect(vi.map((option) => option.description)).toEqual(['một ly bia', 'một ly trà/nước', 'một món ăn nhẹ', null])
  })

  test('the free-text entry is the only one without a description', () => {
    for (const lang of LANGS) {
      expect(presetsFor(lang).filter((option) => option.description === null).map((option) => option.id)).toEqual(['custom'])
    }
  })
})

describe('form validation', () => {
  const context = { seats: 2, ageAffirmed: true, lang: 'vi' } as const

  test('plain Friendly is the default and passes with nothing to fill in or tick', () => {
    expect(DEFAULT_FORM.mode).toBe('friendly')
    for (const seats of [2, 3, 4]) {
      expect(checkForm(DEFAULT_FORM, { seats, ageAffirmed: false, lang: 'vi' })).toEqual({
        ok: true,
        challenge: { mode: 'friendly' },
      })
    }
  })

  test('a preset becomes the short description in the UI language', () => {
    expect(checkForm({ ...DEFAULT_FORM, mode: 'friendly-bet' }, context)).toEqual({
      ok: true,
      challenge: { mode: 'friendly-bet', description: 'một ly bia' },
    })
    expect(checkForm({ ...DEFAULT_FORM, mode: 'friendly-bet', preset: 'snack' }, { ...context, lang: 'en' })).toEqual({
      ok: true,
      challenge: { mode: 'friendly-bet', description: 'a light snack' },
    })
  })

  test('free text is cleaned like the server does (spaces collapse)', () => {
    expect(checkForm(bet('  một   ly   nước cam  '), context)).toEqual({
      ok: true,
      challenge: { mode: 'friendly-bet', description: 'một ly nước cam' },
    })
  })

  test('empty or blank text, control characters and zero-width characters are refused', () => {
    expect(checkForm(bet(''), context)).toEqual({ ok: false, problem: 'description-empty' })
    expect(checkForm(bet('   '), context)).toEqual({ ok: false, problem: 'description-empty' })
    expect(checkForm(bet('một\u200Bly'), context)).toEqual({ ok: false, problem: 'description-invalid' })
    expect(checkForm(bet('a\u0007b'), context)).toEqual({ ok: false, problem: 'description-invalid' })
  })

  test('text is capped at 80 characters, as on the server', () => {
    const long = 'a'.repeat(MAX_REWARD_DESCRIPTION_LENGTH + 20)
    const checked = checkForm(bet(long), context)
    expect(checked.ok && checked.challenge.mode === 'friendly-bet' && checked.challenge.description?.length).toBe(
      MAX_REWARD_DESCRIPTION_LENGTH,
    )
  })

  test('a Friendly Bet needs exactly two seats', () => {
    expect(canOfferBet(2)).toBe(true)
    for (const seats of [1, 3, 4]) {
      expect(canOfferBet(seats)).toBe(false)
      expect(checkForm({ ...DEFAULT_FORM, mode: 'friendly-bet' }, { ...context, seats })).toEqual({ ok: false, problem: 'needs-two' })
    }
  })

  test('the 18+ tick is required for a Friendly Bet until it is affirmed', () => {
    expect(checkForm({ ...DEFAULT_FORM, mode: 'friendly-bet' }, { ...context, ageAffirmed: false })).toEqual({
      ok: false,
      problem: 'age-required',
    })
  })

  test('a seat change away from 2 drops a Friendly Bet back to plain Friendly, otherwise nothing changes', () => {
    const chosen = { ...DEFAULT_FORM, mode: 'friendly-bet' } as const
    expect(afterSeatsChanged(chosen, 3).mode).toBe('friendly')
    expect(afterSeatsChanged(chosen, 2)).toBe(chosen)
    expect(afterSeatsChanged(DEFAULT_FORM, 4)).toBe(DEFAULT_FORM)
  })

  test('every problem has text in both languages', () => {
    for (const lang of LANGS) {
      for (const problem of ['needs-two', 'description-empty', 'description-invalid', 'age-required'] as const) {
        expect(problemText(problem, lang).length).toBeGreaterThan(5)
      }
    }
  })

  test('the host edit form starts from the room: a preset text selects it, other text is custom', () => {
    const view = betView()(0)
    expect(formFromView(view, 'vi')).toEqual({ mode: 'friendly-bet', preset: 'beer', custom: '' })
    expect(formFromView(view, 'en')).toEqual({ mode: 'friendly-bet', preset: 'custom', custom: 'một ly bia' })
    expect(formFromView({ ...view, challenge: undefined }, 'vi')).toEqual(DEFAULT_FORM)
  })
})

describe('age affirmation and the agree message', () => {
  test('either the device or the profile is enough', () => {
    expect(isAgeAffirmed({ stored: false, profileAffirmedAt: null })).toBe(false)
    expect(isAgeAffirmed({ stored: true, profileAffirmedAt: null })).toBe(true)
    expect(isAgeAffirmed({ stored: false, profileAffirmedAt: 1_700_000_000_000 })).toBe(true)
  })

  test('agree is only built with the tick, and always carries ageAffirmed: true', () => {
    expect(buildAgree(false)).toBeNull()
    expect(buildAgree(true)).toEqual({ type: 'agree', ageAffirmed: true })
  })

  test('the age tick is remembered on the device', () => {
    const storage = createRoomsStorage(createMemoryStore(), createMemoryStore())
    expect(storage.age.get()).toBe(false)
    storage.age.set()
    expect(storage.age.get()).toBe(true)
  })
})

// ---------------------------------------------------------------- lobby mapping

describe('lobby agree mapping', () => {
  test('the host proposal counts as the host agreement; the joiner is waiting', () => {
    const view = betView()
    expect(agreementRows(view(0), 'vi').map((row) => [row.nickname, row.agreed, row.label])).toEqual([
      ['An', true, 'Đã đồng ý (người đề xuất)'],
      ['Bình', false, 'Chờ đồng ý'],
    ])
    expect(agreeState(view(0))).toBe('proposer')
    expect(agreeState(view(1))).toBe('must-agree')
  })

  test('after the joiner agrees both rows are agreed and Start has no agreement reason', () => {
    const view = betView({ agreedSeat1: true })
    expect(agreementRows(view(1), 'en').every((row) => row.agreed)).toBe(true)
    expect(agreeState(view(1))).toBe('agreed')
    expect(startBlockReason(view(0), 'vi')).toBeNull()
  })

  test('Start says why it waits, naming who has not agreed, in both languages', () => {
    const view = betView()(0)
    expect(startBlockReason(view, 'vi')).toBe('Chờ Bình đồng ý rồi mới bắt đầu được.')
    expect(startBlockReason(view, 'en')).toBe('Waiting for Bình to agree before you can start.')
  })

  test('plain Friendly and views from before the challenge existed have no agreement UI', () => {
    const server = createFakeRoomServer()
    const code = server.createRoom()
    const plain = viewFor(server.room(code) as Room, 0)
    expect(agreeState(plain)).toBe('none')
    expect(startBlockReason(plain, 'vi')).toBeNull()
    expect(agreeState({ ...plain, challenge: undefined })).toBe('none')
    expect(rewardReminder({ ...plain, challenge: undefined }, 'vi')).toBeNull()
  })

  test('server answers about the agreement get plain text; others fall through to the server message', () => {
    for (const lang of LANGS) {
      expect(challengeErrorText('challenge-invalid', lang)).toBe(copyFor(lang).errorInvalid)
      expect(challengeErrorText('challenge-not-agreed', lang)).toBe(copyFor(lang).errorNotAgreed)
    }
    expect(challengeErrorText('stale', 'vi')).toBeNull()
    expect(challengeErrorText('offline', 'vi')).toBeNull()
  })
})

// ---------------------------------------------------------------- reminder text

describe('result reminder', () => {
  const reminder = (result: RoomOutcome, lang: 'vi' | 'en', seat = 0) =>
    rewardReminder(betView({ outcome: result, status: 'finished' })(seat), lang)

  test('one winner: "{loser} mời {winner}: {description}"', () => {
    expect(reminder(outcome({}), 'vi')).toBe('Bình mời An: một ly bia')
    expect(reminder(outcome({ winner: 1, loser: 0, winners: [1], scores: [2, 9] }), 'vi')).toBe('An mời Bình: một ly bia')
    expect(reminder(outcome({}), 'en')).toBe('Bình treats An: một ly bia')
  })

  test('a tie: nobody treats', () => {
    const tie = outcome({ result: 'tie', winner: null, loser: null, winners: [0, 1], scores: [5, 5] })
    expect(reminder(tie, 'vi')).toBe('Hòa. Không ai phải khao.')
    expect(reminder(tie, 'en')).toBe('A tie. Nobody owes a treat.')
  })

  test('End game or expiry: no winner, the agreement does not apply', () => {
    for (const reason of ['ended', 'expired'] as const) {
      const none = outcome({ reason, result: 'no_winner', winner: null, loser: null, winners: [] })
      expect(reminder(none, 'vi')).toBe('Ván không có người thắng. Thỏa thuận không áp dụng.')
      expect(reminder(none, 'en')).toBe('The game had no winner. The agreement does not apply.')
    }
  })

  test('the same line on both phones, and nothing while the game is still on', () => {
    const done = outcome({})
    expect(reminder(done, 'vi', 0)).toBe(reminder(done, 'vi', 1))
    expect(rewardReminder(betView()(0), 'vi')).toBeNull()
  })

  test('the screen never asks whether the treat happened', () => {
    for (const lang of LANGS) {
      for (const text of [copyFor(lang).reminderDecided, copyFor(lang).reminderTie, copyFor(lang).reminderNoWinner]) {
        expect(text).not.toMatch(/\?/)
      }
    }
  })
})

// ---------------------------------------------------------------- copy guard

describe('copy guard', () => {
  const strings = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []

  const everything = (lang: 'vi' | 'en'): string[] => [
    ...strings(challengeCopy[lang]),
    ...presetsFor(lang).flatMap((option) => [option.label, ...(option.description === null ? [] : [option.description])]),
  ]

  /** The required voluntary/non-alcohol line is the one place that may say Lexcraft does not handle money. */
  const scanned = (lang: 'vi' | 'en'): string[] => everything(lang).map((text) => text.replace(challengeCopy[lang].note, ''))

  test('no text mentions money, payment, wagering or Scrabble', () => {
    const banned = /money|payment|\bpay(s|ing)?\b|tiền|cược|thanh toán|\bbet(s|ting)?\b|wager|gambl|prize|jackpot|scrabble/i
    for (const lang of LANGS) {
      for (const text of scanned(lang)) expect(text).not.toMatch(banned)
    }
  })

  test('the required voluntary line is there word for word (vi) and says non-alcoholic in en', () => {
    expect(challengeCopy.vi.note).toBe(
      'Thỏa thuận vui, tự nguyện. Có thể bỏ qua hoặc chọn đồ không cồn. Lexcraft không xử lý tiền hay đồ uống.',
    )
    expect(challengeCopy.en.note).toMatch(/voluntary/)
    expect(challengeCopy.en.note).toMatch(/non-alcoholic/)
  })

  test('vi and en have the same keys, the same placeholders and no empty text', () => {
    expect(Object.keys(challengeCopy.vi).sort()).toEqual(Object.keys(challengeCopy.en).sort())
    const holders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(challengeCopy.vi) as (keyof typeof challengeCopy.vi)[]) {
      expect(challengeCopy.vi[key].trim()).not.toBe('')
      expect(challengeCopy.en[key].trim()).not.toBe('')
      expect(holders(challengeCopy.vi[key])).toEqual(holders(challengeCopy.en[key]))
    }
  })

  test('the guard itself catches a bad string (it is not vacuous)', () => {
    const banned = /money|payment|tiền|cược|scrabble/i
    expect('cược tiền').toMatch(banned)
    expect('Scrabble').toMatch(banned)
    expect('payment').toMatch(banned)
  })
})

// ---------------------------------------------------------------- against the fake room server

/** Inert timers: the tests below never wait on a heartbeat or a reconnect. */
const timers: Timers = {
  setTimeout: () => 0,
  clearTimeout: () => undefined,
  setInterval: () => 0,
  clearInterval: () => undefined,
}

function seat(server: ReturnType<typeof createFakeRoomServer>, code: string, nickname: string) {
  const storage: RoomsStorage = createRoomsStorage(createMemoryStore(), createMemoryStore())
  const client: RoomClient = createRoomClient({ code, nickname, transport: server.transport, storage, timers })
  client.start()
  return client
}

const viewOf = (client: RoomClient) => client.getSnapshot().view

describe('Friendly Bet against the fake room server', () => {
  async function table(description = 'một ly bia') {
    const server = createFakeRoomServer({ random: createSeededRandom(7) })
    const code = server.createRoom({ challenge: { mode: 'friendly-bet', description } })
    const host = seat(server, code, 'An')
    await tick()
    const guest = seat(server, code, 'Bình')
    await tick()
    return { server, code, host, guest }
  }

  function finishByPassing(host: RoomClient, guest: RoomClient) {
    for (let turn = 0; turn < 10 && viewOf(host)?.status === 'playing'; turn += 1) {
      const view = viewOf(host)
      const mover = view?.game?.currentPlayerIndex === 0 ? host : guest
      mover.pass(view?.version ?? 0)
    }
  }

  test('create → join → the host waits for the joiner, who must tap agree', async () => {
    const { host, guest } = await table()
    expect(viewOf(host)?.challenge?.mode).toBe('friendly-bet')
    expect(viewOf(guest)?.challenge?.description).toBe('một ly bia')
    expect(viewOf(host)?.challenge?.agreed).toEqual([true, false])
    expect(startBlockReason(viewOf(host)!, 'vi')).toBe('Chờ Bình đồng ý rồi mới bắt đầu được.')
    expect(agreeState(viewOf(guest)!)).toBe('must-agree')

    // Start before the agreement is refused by the server; the UI shows plain text for it.
    host.startGame()
    expect(viewOf(host)?.status).toBe('lobby')
    expect(host.getSnapshot().error?.code).toBe('challenge-not-agreed')
    expect(challengeErrorText(host.getSnapshot().error!.code, 'vi')).toBe(copyFor('vi').errorNotAgreed)
    host.dispose()
    guest.dispose()
  })

  test('agree → start → finish by tie shows the tie line on both phones', async () => {
    const { host, guest } = await table()
    guest.agree()
    expect(viewOf(host)?.challenge?.allAgreed).toBe(true)
    expect(viewOf(guest)?.challenge?.agreed).toEqual([true, true])
    expect(startBlockReason(viewOf(host)!, 'vi')).toBeNull()

    host.startGame()
    expect(viewOf(host)?.status).toBe('playing')
    finishByPassing(host, guest)
    expect(viewOf(host)?.status).toBe('finished')
    for (const phone of [host, guest]) {
      for (const lang of LANGS) {
        expect(rewardReminder(viewOf(phone)!, lang)).toBe(lang === 'vi' ? 'Hòa. Không ai phải khao.' : 'A tie. Nobody owes a treat.')
      }
    }
    host.dispose()
    guest.dispose()
  })

  test('a scored move decides the game: the same "{loser} mời {winner}" line on both phones', async () => {
    const { host, guest } = await table('một ly trà/nước')
    guest.agree()
    host.startGame()
    const rack = viewOf(host)?.myRack ?? []
    host.place(
      [
        { x: 7, y: 7, letter: rack[0] as string },
        { x: 8, y: 7, letter: rack[1] as string },
      ],
      viewOf(host)?.version ?? 0,
    )
    finishByPassing(host, guest)
    expect(viewOf(guest)?.status).toBe('finished')
    expect(rewardReminder(viewOf(host)!, 'vi')).toBe('Bình mời An: một ly trà/nước')
    expect(rewardReminder(viewOf(guest)!, 'vi')).toBe('Bình mời An: một ly trà/nước')
    expect(rewardReminder(viewOf(guest)!, 'en')).toBe('Bình treats An: một ly trà/nước')
    host.dispose()
    guest.dispose()
  })

  test('End game after a player was away: no winner, the agreement does not apply', async () => {
    const { server, host, guest } = await table()
    guest.agree()
    host.startGame()
    guest.dispose() // the guest's socket closes: disconnected
    server.setNow(1_700_000_000_000 + 6 * 60_000)
    host.endGame()
    expect(viewOf(host)?.status).toBe('closed')
    expect(rewardReminder(viewOf(host)!, 'vi')).toBe('Ván không có người thắng. Thỏa thuận không áp dụng.')
    host.dispose()
  })

  test('the host changing the text clears the joiner agreement and Start waits again', async () => {
    const { host, guest } = await table()
    guest.agree()
    expect(viewOf(host)?.challenge?.allAgreed).toBe(true)

    expect(host.proposeChallenge({ mode: 'friendly-bet', description: 'một món ăn nhẹ' })).toBe(true)
    expect(viewOf(guest)?.challenge?.description).toBe('một món ăn nhẹ')
    expect(viewOf(guest)?.challenge?.agreed).toEqual([true, false])
    expect(startBlockReason(viewOf(host)!, 'vi')).not.toBeNull()
    expect(agreeState(viewOf(guest)!)).toBe('must-agree')

    // The host can also go back to plain Friendly: nothing left to agree to.
    host.proposeChallenge({ mode: 'friendly' })
    expect(agreeState(viewOf(guest)!)).toBe('none')
    expect(startBlockReason(viewOf(host)!, 'vi')).toBeNull()
    host.dispose()
    guest.dispose()
  })

  test('plain Friendly: no agreement step at all, Start works at once and there is no reminder', async () => {
    const server = createFakeRoomServer({ random: createSeededRandom(3) })
    const code = server.createRoom()
    const host = seat(server, code, 'An')
    await tick()
    const guest = seat(server, code, 'Bình')
    await tick()
    expect(viewOf(host)?.challenge?.mode).toBe('friendly')
    expect(agreeState(viewOf(guest)!)).toBe('none')
    expect(startBlockReason(viewOf(host)!, 'vi')).toBeNull()
    host.startGame()
    expect(viewOf(host)?.status).toBe('playing')
    finishByPassing(host, guest)
    expect(rewardReminder(viewOf(host)!, 'vi')).toBeNull()
    host.dispose()
    guest.dispose()
  })

  test('only the host can change the proposal', async () => {
    const { guest, host } = await table()
    guest.proposeChallenge({ mode: 'friendly-bet', description: 'sneaky' })
    expect(guest.getSnapshot().error?.code).toBe('not-host')
    expect(viewOf(host)?.challenge?.description).toBe('một ly bia')
    host.dispose()
    guest.dispose()
  })
})
