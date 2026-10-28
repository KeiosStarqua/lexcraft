import type { MatchHistoryEntry, MatchHistoryPage, MatchResult } from '@/core'
import { fill } from '../copy'
import type { Lang } from '../lang'
import type { HistoryCopy } from './history-copy'

/** Pure view model of one history row: everything the list renders, as text. */
export interface MatchRow {
  readonly id: string
  readonly dateTime: string
  readonly dateLabel: string
  readonly where: string
  readonly title: string
  readonly result: MatchResult
  readonly resultLabel: string
  /** Why there was no winner (`ended` / `expired`), else `null`. */
  readonly note: string | null
  readonly scores: string
  /** The agreed words and how the result applies to them; `null` for plain Friendly. */
  readonly agreement: string | null
}

const LOCALES: Record<Lang, string> = { vi: 'vi-VN', en: 'en-GB' }

export function formatMatchDate(epochMs: number, lang: Lang, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(epochMs))
}

function agreementOf(entry: MatchHistoryEntry, copy: HistoryCopy): string | null {
  if (entry.rewardMode !== 'friendly-bet' || entry.rewardText === null) return null
  const text = entry.rewardText
  if (entry.reason !== 'completed') return `${copy.agreementLabel}: ${text}. ${copy.agreementVoid}`
  const winner = entry.players.find((p) => p.result === 'win')
  const loser = entry.players.find((p) => p.result === 'loss')
  if (winner && loser && entry.players.length === 2) {
    const names = { loser: loser.me ? copy.you : loser.nickname, winner: winner.me ? copy.you : winner.nickname, text }
    return `${copy.agreementLabel}: ${fill(copy.agreementDecided, names)}`
  }
  return `${copy.agreementLabel}: ${text}. ${copy.agreementTie}`
}

export function describeMatch(entry: MatchHistoryEntry, lang: Lang, copy: HistoryCopy, timeZone?: string): MatchRow {
  const mine = entry.players.find((p) => p.me)
  const opponents = entry.players.filter((p) => !p.me).map((p) => p.nickname)
  const result: MatchResult = mine?.result ?? 'none'
  return {
    id: entry.id,
    dateTime: new Date(entry.finishedAt).toISOString(),
    dateLabel: formatMatchDate(entry.finishedAt, lang, timeZone),
    where: entry.table ? `${entry.venue} · ${fill(copy.table, { table: entry.table })}` : entry.venue,
    title: opponents.length > 0 ? fill(copy.against, { names: opponents.join(', ') }) : copy.againstNobody,
    result,
    resultLabel: copy.results[result],
    note: entry.reason === 'ended' ? copy.endedEarly : entry.reason === 'expired' ? copy.expired : null,
    scores: entry.players.map((p) => `${p.me ? copy.you : p.nickname} ${p.score}`).join(' · '),
    agreement: agreementOf(entry, copy),
  }
}

export type HistoryState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'error' }
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'list'
      readonly entries: readonly MatchHistoryEntry[]
      readonly hasMore: boolean
      readonly loadingMore: boolean
      /** Loading the next page failed: `offline` when the device has no connection. */
      readonly moreError: 'offline' | 'error' | null
    }

export interface HistoryQuerySnapshot {
  readonly status: 'pending' | 'error' | 'success'
  /** React Query: `paused` = the query waits for the network. */
  readonly fetchStatus: 'fetching' | 'paused' | 'idle'
  readonly pages: readonly MatchHistoryPage[] | undefined
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly isFetchNextPageError: boolean
  readonly online: boolean
}

/** Maps the infinite query onto the screen states (empty, error and offline included). */
export function deriveHistoryState(q: HistoryQuerySnapshot): HistoryState {
  if (q.status === 'pending') return q.fetchStatus === 'paused' || !q.online ? { kind: 'offline' } : { kind: 'loading' }
  // A failed background refetch keeps the pages already on screen.
  if (!q.pages) return q.online ? { kind: 'error' } : { kind: 'offline' }
  const entries = q.pages.flatMap((page) => page.matches)
  if (entries.length === 0) return { kind: 'empty' }
  return {
    kind: 'list',
    entries,
    hasMore: q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    moreError: q.isFetchNextPageError ? (q.online ? 'error' : 'offline') : null,
  }
}
