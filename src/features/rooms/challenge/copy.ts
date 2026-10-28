import type { Lang } from '@/features/account/lang'

/**
 * Friendly / Friendly Bet copy (plan 4.2, unit F3), Vietnamese first (the pilot is a
 * Vietnamese pub) and English. Wording is deliberate: a voluntary social agreement
 * between two players, never a stake. `copy.test.ts` fails the build on any text that
 * talks about payment, and the one required line (`note`) is the only place the word
 * for money may appear, to say Lexcraft does not handle it.
 */

const vi = {
  // Create form and host edit
  modeLabel: 'Kiểu chơi',
  friendlyTitle: 'Chơi vui',
  friendlyHint: 'Chỉ chơi cho vui',
  betTitle: 'Chơi vui có thỏa thuận',
  betHint: 'Hai người tự thỏa thuận một lời mời nhỏ',
  betNeedsTwo: 'Chỉ chọn được khi phòng có đúng 2 người chơi.',
  note: 'Thỏa thuận vui, tự nguyện. Có thể bỏ qua hoặc chọn đồ không cồn. Lexcraft không xử lý tiền hay đồ uống.',
  presetsLabel: 'Người thua mời gì?',
  customLabel: 'Bạn muốn mời gì?',
  customPlaceholder: 'ví dụ: một ly nước cam',
  customCounter: '{count}/{max} ký tự',
  ageLabel: 'Tôi từ 18 tuổi trở lên',
  ageHelp: 'Chỉ hỏi một lần trên thiết bị này.',
  problemDescriptionEmpty: 'Hãy nhập vài chữ mô tả lời mời.',
  problemDescriptionInvalid: 'Nội dung có ký tự không dùng được. Hãy gõ lại bằng chữ thường.',
  problemAgeRequired: 'Hãy xác nhận bạn từ 18 tuổi trở lên để chọn thỏa thuận.',
  problemNeedsTwo: 'Thỏa thuận chỉ dùng được khi phòng có đúng 2 người chơi.',

  // Lobby
  proposalTitle: 'Thỏa thuận',
  proposalLine: 'Người thua mời người thắng: {description}',
  proposedBy: 'Do {host} đề xuất',
  seatsLabel: 'Ai đã đồng ý',
  seatAgreed: 'Đã đồng ý',
  seatProposed: 'Đã đồng ý (người đề xuất)',
  seatWaiting: 'Chờ đồng ý',
  agreeButton: 'Đồng ý',
  agreeHelp: 'Bạn có thể rời phòng nếu không muốn tham gia thỏa thuận.',
  youAgreed: 'Bạn đã đồng ý.',
  editButton: 'Sửa thỏa thuận',
  editWarning: 'Khi bạn sửa, mọi người phải đồng ý lại.',
  saveButton: 'Lưu thỏa thuận',
  cancelButton: 'Hủy',
  startBlocked: 'Chờ {names} đồng ý rồi mới bắt đầu được.',
  hostWaiting: 'Chờ {names} đồng ý.',
  frozen: 'Thỏa thuận đã chốt khi ván bắt đầu.',

  // Result reminder
  reminderTitle: 'Thỏa thuận',
  reminderDecided: '{loser} mời {winner}: {description}',
  reminderTie: 'Hòa. Không ai phải khao.',
  reminderNoWinner: 'Ván không có người thắng. Thỏa thuận không áp dụng.',

  // Server answers
  errorInvalid: 'Thỏa thuận chưa hợp lệ. Kiểm tra lại nội dung rồi thử lại.',
  errorNotAgreed: 'Cần mọi người đồng ý thỏa thuận trước khi bắt đầu.',
}

const en: typeof vi = {
  modeLabel: 'Game type',
  friendlyTitle: 'Friendly',
  friendlyHint: 'Just for fun',
  betTitle: 'Friendly with an agreement',
  betHint: 'Two players agree on a small treat',
  betNeedsTwo: 'Only available when the room has exactly 2 players.',
  note: 'A friendly, voluntary agreement. You can skip it or pick a non-alcoholic treat. Lexcraft does not handle money or drinks.',
  presetsLabel: 'What does the loser treat?',
  customLabel: 'What is the treat?',
  customPlaceholder: 'for example: an orange juice',
  customCounter: '{count}/{max} characters',
  ageLabel: 'I am 18 or older',
  ageHelp: 'Asked once on this device.',
  problemDescriptionEmpty: 'Write a few words describing the treat.',
  problemDescriptionInvalid: 'The text has characters that cannot be used. Retype it with plain text.',
  problemAgeRequired: 'Confirm you are 18 or older to choose an agreement.',
  problemNeedsTwo: 'An agreement needs exactly 2 players in the room.',

  proposalTitle: 'Agreement',
  proposalLine: 'The loser treats the winner: {description}',
  proposedBy: 'Proposed by {host}',
  seatsLabel: 'Who has agreed',
  seatAgreed: 'Agreed',
  seatProposed: 'Agreed (proposed it)',
  seatWaiting: 'Waiting to agree',
  agreeButton: 'Agree',
  agreeHelp: 'If you would rather not, you can leave the room.',
  youAgreed: 'You agreed.',
  editButton: 'Change the agreement',
  editWarning: 'If you change it, everyone has to agree again.',
  saveButton: 'Save the agreement',
  cancelButton: 'Cancel',
  startBlocked: 'Waiting for {names} to agree before you can start.',
  hostWaiting: 'Waiting for {names} to agree.',
  frozen: 'The agreement was fixed when the game started.',

  reminderTitle: 'Agreement',
  reminderDecided: '{loser} treats {winner}: {description}',
  reminderTie: 'A tie. Nobody owes a treat.',
  reminderNoWinner: 'The game had no winner. The agreement does not apply.',

  errorInvalid: 'That agreement is not valid. Check the text and try again.',
  errorNotAgreed: 'Everyone has to agree before the game can start.',
}

export type ChallengeCopy = typeof vi

export const challengeCopy: Record<Lang, ChallengeCopy> = { vi, en }

export const copyFor = (lang: Lang): ChallengeCopy => challengeCopy[lang]

/** Replaces `{name}` placeholders; unknown ones stay. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))
}
