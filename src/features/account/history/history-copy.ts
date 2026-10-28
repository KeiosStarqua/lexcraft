import type { Lang } from '../lang'

/**
 * Match-history copy (plan F4, 4.2). The agreement is shown as the words both
 * players agreed to; there is no status for whether it was carried out, and
 * nothing here mentions money or drinks as a payment.
 */
const vi = {
  title: 'Lịch sử ván chơi',
  description: 'Các ván chơi trực tuyến gần đây của bạn.',

  guestTitle: 'Đăng nhập để giữ lịch sử',
  guestBody: 'Chơi như khách vẫn bình thường. Sau khi đăng nhập, các ván chơi trực tuyến sẽ hiện ở đây.',

  loading: 'Đang tải lịch sử…',
  emptyTitle: 'Chưa có ván nào',
  emptyBody: 'Các ván chơi trực tuyến khi đã đăng nhập sẽ hiện ở đây.',
  error: 'Chưa tải được lịch sử. Thử lại nhé.',
  offline: 'Bạn đang ngoại tuyến. Lịch sử sẽ tải khi có mạng trở lại.',
  retry: 'Thử lại',
  loadMore: 'Xem thêm',
  loadingMore: 'Đang tải…',
  loadMoreError: 'Chưa tải thêm được. Thử lại nhé.',
  loadMoreOffline: 'Bạn đang ngoại tuyến. Thử lại khi có mạng.',

  listLabel: 'Các ván gần đây, mới nhất trước',
  against: 'Gặp {names}',
  againstNobody: 'Ván chơi trực tuyến',
  you: 'Bạn',
  table: 'Bàn {table}',

  results: {
    win: 'Thắng',
    loss: 'Thua',
    tie: 'Hòa',
    none: 'Không có người thắng',
  },
  endedEarly: 'Kết thúc sớm',
  expired: 'Phòng đã hết hạn',

  agreementLabel: 'Thỏa thuận',
  agreementDecided: '{loser} mời {winner}: {text}',
  agreementTie: 'Hòa. Không ai phải khao.',
  agreementVoid: 'Ván không có người thắng. Thỏa thuận không áp dụng.',
}

type HistoryCopy = typeof vi

const en: HistoryCopy = {
  title: 'Match history',
  description: 'Your recent online games.',

  guestTitle: 'Sign in to keep your history',
  guestBody: 'Playing as a guest is fine. After you sign in, your online games will show up here.',

  loading: 'Loading your history…',
  emptyTitle: 'No games yet',
  emptyBody: 'Online games you play while signed in will show up here.',
  error: 'Could not load your history. Please try again.',
  offline: 'You are offline. Your history will load when you are back online.',
  retry: 'Try again',
  loadMore: 'Show more',
  loadingMore: 'Loading…',
  loadMoreError: 'Could not load more. Please try again.',
  loadMoreOffline: 'You are offline. Try again when you have a connection.',

  listLabel: 'Recent games, newest first',
  against: 'Against {names}',
  againstNobody: 'Online game',
  you: 'You',
  table: 'Table {table}',

  results: {
    win: 'Won',
    loss: 'Lost',
    tie: 'Tied',
    none: 'No winner',
  },
  endedEarly: 'Ended early',
  expired: 'Room expired',

  agreementLabel: 'Agreement',
  agreementDecided: '{loser} treats {winner}: {text}',
  agreementTie: 'A tie. Nobody treats anybody.',
  agreementVoid: 'The game had no winner. The agreement does not apply.',
}

const COPY: Record<Lang, HistoryCopy> = { vi, en }

export function historyCopyFor(lang: Lang): HistoryCopy {
  return COPY[lang]
}

export type { HistoryCopy }
