import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MatchHistoryEntry } from '@/core'
import { historyCopyFor } from './history-copy'
import { deriveHistoryState, describeMatch, type HistoryQuerySnapshot, type HistoryState } from './history-model'
import { MatchHistoryGuest, MatchHistoryView } from './match-history-view'

const at = Date.UTC(2026, 9, 28, 12, 30)

function entry(patch: Partial<MatchHistoryEntry> = {}): MatchHistoryEntry {
  return {
    id: 'room-1',
    venue: 'beer-house',
    table: '7',
    finishedAt: at,
    reason: 'completed',
    rewardMode: 'friendly',
    rewardText: null,
    players: [
      { nickname: 'Minh', result: 'win', score: 120, me: true },
      { nickname: 'Lan', result: 'loss', score: 98, me: false },
    ],
    ...patch,
  }
}

const bet = (patch: Partial<MatchHistoryEntry> = {}) =>
  entry({ rewardMode: 'friendly-bet', rewardText: 'Người thua mời người thắng một ly trà', ...patch })

const noop = () => undefined
const render = (state: HistoryState, lang: 'vi' | 'en' = 'vi') =>
  renderToStaticMarkup(<MatchHistoryView lang={lang} state={state} onRetry={noop} onLoadMore={noop} timeZone="UTC" />)
const list = (entries: MatchHistoryEntry[], extra: Partial<Extract<HistoryState, { kind: 'list' }>> = {}): HistoryState => ({
  kind: 'list',
  entries,
  hasMore: false,
  loadingMore: false,
  moreError: null,
  ...extra,
})

describe('history states', () => {
  test('loading is a status line', () => {
    const html = render({ kind: 'loading' })
    expect(html).toContain('role="status"')
    expect(html).toContain('Đang tải lịch sử')
  })
  test('empty explains where games will show up', () => {
    const html = render({ kind: 'empty' })
    expect(html).toContain('Chưa có ván nào')
    expect(html).not.toContain('<ol')
  })
  test('error is an alert with a retry button', () => {
    const html = render({ kind: 'error' }, 'en')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Could not load your history')
    expect(html).toContain('Try again')
  })
  test('offline says so and offers no retry', () => {
    const html = render({ kind: 'offline' }, 'en')
    expect(html).toContain('You are offline')
    expect(html).not.toContain('<button')
  })
  test('guest card says to sign in to keep the history, with no list', () => {
    const html = renderToStaticMarkup(<MatchHistoryGuest lang="vi" />)
    expect(html).toContain('Đăng nhập để giữ lịch sử')
    expect(html).not.toContain('<ol')
  })
})

describe('history list', () => {
  test('a row shows date, venue and table, opponent, scores and a text result chip', () => {
    const html = render(list([entry()]))
    expect(html).toContain('Gặp Lan')
    expect(html).toContain('beer-house · Bàn 7')
    expect(html).toMatch(/<time date[Tt]ime="2026-10-28T12:30:00.000Z">/)
    expect(html).toContain('Bạn 120 · Lan 98')
    expect(html).toContain('data-result="win"')
    expect(html).toContain('>Thắng<')
  })
  test('every result has its own words, not just a colour', () => {
    const labels = new Set<string>()
    for (const result of ['win', 'loss', 'tie', 'none'] as const) {
      const row = describeMatch(entry({ players: [{ nickname: 'Minh', result, score: 1, me: true }] }), 'en', historyCopyFor('en'), 'UTC')
      expect(row.resultLabel.length).toBeGreaterThan(2)
      labels.add(row.resultLabel)
    }
    expect(labels.size).toBe(4)
    expect(render(list([entry({ players: [{ nickname: 'Minh', result: 'loss', score: 1, me: true }] })]))).toContain('>Thua<')
  })
  test('plain Friendly shows no agreement line', () => {
    expect(describeMatch(entry(), 'vi', historyCopyFor('vi'), 'UTC').agreement).toBeNull()
    expect(render(list([entry()]))).not.toContain('Thỏa thuận')
  })
  test('a decided Friendly Bet shows the agreement as who treats whom', () => {
    const mine = describeMatch(bet(), 'vi', historyCopyFor('vi'), 'UTC').agreement
    expect(mine).toBe('Thỏa thuận: Lan mời Bạn: Người thua mời người thắng một ly trà')
    const lost = bet({
      players: [
        { nickname: 'Minh', result: 'loss', score: 50, me: true },
        { nickname: 'Lan', result: 'win', score: 98, me: false },
      ],
    })
    expect(describeMatch(lost, 'en', historyCopyFor('en'), 'UTC').agreement).toBe(
      'Agreement: You treats Lan: Người thua mời người thắng một ly trà',
    )
  })
  test('a tie and an unfinished game keep the words and say the agreement does not bind', () => {
    const tie = bet({
      players: [
        { nickname: 'Minh', result: 'tie', score: 70, me: true },
        { nickname: 'Lan', result: 'tie', score: 70, me: false },
      ],
    })
    expect(describeMatch(tie, 'vi', historyCopyFor('vi'), 'UTC').agreement).toContain('Hòa. Không ai phải khao.')
    const ended = bet({
      reason: 'ended',
      players: [
        { nickname: 'Minh', result: 'none', score: 10, me: true },
        { nickname: 'Lan', result: 'none', score: 12, me: false },
      ],
    })
    const row = describeMatch(ended, 'vi', historyCopyFor('vi'), 'UTC')
    expect(row.agreement).toContain('Người thua mời người thắng một ly trà')
    expect(row.agreement).toContain('Thỏa thuận không áp dụng.')
    expect(row.note).toBe('Kết thúc sớm')
    expect(describeMatch({ ...ended, reason: 'expired' }, 'en', historyCopyFor('en'), 'UTC').note).toBe('Room expired')
  })
  test('an erased opponent keeps the server placeholder name', () => {
    const html = render(list([entry({ players: [
      { nickname: 'Minh', result: 'win', score: 5, me: true },
      { nickname: 'Đã xoá', result: 'loss', score: 1, me: false },
    ] })]))
    expect(html).toContain('Gặp Đã xoá')
  })
  test('the list is labelled and Load more shows only when there is a next page', () => {
    expect(render(list([entry()]))).not.toContain('Xem thêm')
    const more = render(list([entry()], { hasMore: true }))
    expect(more).toContain('<ol aria-label=')
    expect(more).toContain('Xem thêm')
    expect(render(list([entry()], { hasMore: true, loadingMore: true }))).toContain('disabled')
  })
  test('a failed next page keeps the rows and says why, online or offline', () => {
    const failed = render(list([entry()], { hasMore: true, moreError: 'error' }), 'en')
    expect(failed).toContain('Against Lan')
    expect(failed).toContain('Could not load more')
    expect(failed).toContain('Try again')
    expect(render(list([entry()], { hasMore: true, moreError: 'offline' }), 'en')).toContain('You are offline. Try again')
  })
})

describe('deriveHistoryState', () => {
  const base: HistoryQuerySnapshot = {
    status: 'success',
    fetchStatus: 'idle',
    pages: [{ matches: [entry()], nextBefore: at }],
    hasNextPage: true,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    online: true,
  }
  test('first load, paused (offline) and offline errors', () => {
    expect(deriveHistoryState({ ...base, status: 'pending', fetchStatus: 'fetching', pages: undefined })).toEqual({ kind: 'loading' })
    expect(deriveHistoryState({ ...base, status: 'pending', fetchStatus: 'paused', pages: undefined })).toEqual({ kind: 'offline' })
    expect(deriveHistoryState({ ...base, status: 'error', pages: undefined })).toEqual({ kind: 'error' })
    expect(deriveHistoryState({ ...base, status: 'error', pages: undefined, online: false })).toEqual({ kind: 'offline' })
  })
  test('no rows on the first page is empty; rows give a list with paging flags', () => {
    expect(deriveHistoryState({ ...base, pages: [{ matches: [], nextBefore: null }], hasNextPage: false })).toEqual({ kind: 'empty' })
    const state = deriveHistoryState({ ...base, pages: [...base.pages!, { matches: [entry({ id: 'room-2' })], nextBefore: null }] })
    expect(state.kind === 'list' && state.entries.map((e) => e.id)).toEqual(['room-1', 'room-2'])
    expect(deriveHistoryState({ ...base, isFetchNextPageError: true })).toMatchObject({ kind: 'list', moreError: 'error' })
    expect(deriveHistoryState({ ...base, isFetchNextPageError: true, online: false })).toMatchObject({ moreError: 'offline' })
  })
  test('a failed refetch keeps the rows on screen', () => {
    expect(deriveHistoryState({ ...base, status: 'error' }).kind).toBe('list')
  })
})

describe('history copy', () => {
  const strings = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []
  test('vi and en have the same keys and placeholders, none empty', () => {
    const vi = historyCopyFor('vi')
    const en = historyCopyFor('en')
    expect(Object.keys(vi).sort()).toEqual(Object.keys(en).sort())
    const holders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(vi) as (keyof typeof vi)[]) {
      if (typeof vi[key] === 'string') expect(holders(vi[key] as string)).toEqual(holders(en[key] as string))
    }
    for (const text of [...strings(vi), ...strings(en)]) expect(text.trim()).not.toBe('')
  })
  test('no money, payment, fulfilment status or Scrabble wording', () => {
    const banned = /tiền|cược|thanh toán|đã trả|đã mời|đã khao|hoàn thành thỏa|money|payment|paid|fulfil|owes|scrabble/i
    for (const lang of ['vi', 'en'] as const) {
      for (const text of strings(historyCopyFor(lang))) expect(text).not.toMatch(banned)
    }
    const html = render(list([bet()])) + render(list([bet()]), 'en')
    expect(html).not.toMatch(banned)
  })
})
