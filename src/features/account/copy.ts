import type { Lang } from './lang'

/** Account-flow copy in Vietnamese (primary, the pilot is a Vietnamese pub) and English. No game-rule wording lives here. */
const vi = {
  langName: 'Tiếng Việt',
  switchLang: 'English',
  switchLangLabel: 'Switch to English',

  chipSignIn: 'Đăng nhập với Google',
  chipOpenInBrowser: 'Mở bằng Safari/Chrome để đăng nhập',
  chipSignedIn: 'Tài khoản của {name}',
  chipLoading: 'Đang kiểm tra tài khoản',

  inAppTitle: 'Mở bằng Safari/Chrome để đăng nhập',
  inAppBody:
    'Google không cho đăng nhập trong trình duyệt của ứng dụng như {app}. Bạn vẫn chơi bình thường như khách. Để đăng nhập, hãy mở trang này bằng Safari hoặc Chrome.',
  inAppApps: {
    zalo: 'Zalo',
    facebook: 'Facebook',
    messenger: 'Messenger',
    instagram: 'Instagram',
    line: 'Line',
    tiktok: 'TikTok',
    webview: 'ứng dụng này',
  },
  copyLink: 'Sao chép liên kết',
  copied: 'Đã sao chép',
  copyFailed: 'Không sao chép được. Hãy giữ vào thanh địa chỉ để chép.',

  signInFailed: 'Không bắt đầu được đăng nhập. Thử lại sau nhé.',

  accountTitle: 'Tài khoản',
  accountDescription: 'Biệt danh, ảnh đại diện và dữ liệu của bạn.',
  guestTitle: 'Bạn đang chơi như khách',
  guestBody: 'Không cần tài khoản để chơi. Đăng nhập chỉ để nhớ biệt danh của bạn ở lần sau.',
  signInUnavailable: 'Đăng nhập chưa được bật. Bạn vẫn chơi như khách.',
  serviceDownTitle: 'Tài khoản tạm thời không dùng được',
  serviceDownBody: 'Bạn vẫn chơi như khách: chơi một máy và phòng chơi trực tuyến không bị ảnh hưởng. Thử lại sau ít phút.',
  loadingAccount: 'Đang tải tài khoản…',
  retry: 'Thử lại',
  devSignInTitle: 'Đăng nhập thử (chỉ khi phát triển)',
  devSignInName: 'Tên thử',
  devSignInButton: 'Đăng nhập thử',
  devSignInFailed: 'Không đăng nhập thử được. Dịch vụ tài khoản có đang chạy không?',

  nicknameLabel: 'Biệt danh',
  nicknameHelp: 'Tên hiện ở bàn chơi. Tối đa {max} ký tự.',
  nicknameSave: 'Lưu biệt danh',
  nicknameSaved: 'Đã lưu biệt danh.',
  nicknameProblems: {
    empty: 'Hãy nhập biệt danh.',
    'too-long': 'Biệt danh tối đa {max} ký tự.',
    unchanged: 'Biệt danh vẫn như cũ.',
  },
  nicknameInvalid: 'Biệt danh này không dùng được. Hãy thử tên khác.',
  nicknameOfferTitle: 'Dùng “{name}” làm biệt danh?',
  nicknameOfferBody: 'Đây là tên bạn đã dùng khi chơi với tư cách khách trên máy này.',
  nicknameOfferUse: 'Dùng tên này',
  nicknameOfferSkip: 'Không, cảm ơn',

  avatarTitle: 'Ảnh đại diện',
  avatarNone: 'Chưa có ảnh đại diện. Chữ cái đầu của biệt danh được dùng thay.',

  signOut: 'Đăng xuất',
  signOutFailed: 'Không đăng xuất được. Thử lại nhé.',
  signedOutNote: 'Đã đăng xuất. Bạn đang chơi như khách.',

  dangerTitle: 'Xoá tài khoản và dữ liệu',
  dangerBody:
    'Xoá tài khoản, biệt danh, ảnh đại diện và các phiên đăng nhập của bạn. Các ván đã chơi vẫn được giữ nhưng không còn gắn với bạn. Không thể hoàn tác.',
  dangerStart: 'Xoá tài khoản…',
  dangerConfirmTitle: 'Xoá vĩnh viễn tài khoản này?',
  dangerConfirm: 'Xoá vĩnh viễn',
  dangerCancel: 'Giữ tài khoản',
  deleting: 'Đang xoá…',
  deleteFailed: 'Chưa xoá được tài khoản. Không có gì bị mất, thử lại nhé.',
  deletedNote: 'Đã xoá tài khoản và dữ liệu. Bạn đang chơi như khách.',

  privacyLink: 'Quyền riêng tư và dữ liệu',
  backHome: 'Về trang chính',
  settingsAccountTitle: 'Tài khoản',
  settingsAccountBody: 'Đăng nhập để nhớ biệt danh. Không bắt buộc.',
}

type Copy = typeof vi

const en: Copy = {
  langName: 'English',
  switchLang: 'Tiếng Việt',
  switchLangLabel: 'Chuyển sang tiếng Việt',

  chipSignIn: 'Sign in with Google',
  chipOpenInBrowser: 'Open in Safari/Chrome to sign in',
  chipSignedIn: "{name}'s account",
  chipLoading: 'Checking your account',

  inAppTitle: 'Open in Safari/Chrome to sign in',
  inAppBody:
    'Google does not allow sign-in inside the browser of apps like {app}. You can still play as a guest. To sign in, open this page in Safari or Chrome.',
  inAppApps: {
    zalo: 'Zalo',
    facebook: 'Facebook',
    messenger: 'Messenger',
    instagram: 'Instagram',
    line: 'Line',
    tiktok: 'TikTok',
    webview: 'this app',
  },
  copyLink: 'Copy link',
  copied: 'Copied',
  copyFailed: 'Could not copy. Press and hold the address bar to copy it.',

  signInFailed: 'Could not start sign-in. Please try again later.',

  accountTitle: 'Account',
  accountDescription: 'Your nickname, avatar and data.',
  guestTitle: 'You are playing as a guest',
  guestBody: 'You do not need an account to play. Signing in only remembers your nickname next time.',
  signInUnavailable: 'Sign-in is not turned on yet. You can keep playing as a guest.',
  serviceDownTitle: 'Accounts are temporarily unavailable',
  serviceDownBody: 'You can keep playing as a guest: local play and online rooms are not affected. Try again in a few minutes.',
  loadingAccount: 'Loading your account…',
  retry: 'Try again',
  devSignInTitle: 'Test sign-in (development only)',
  devSignInName: 'Test name',
  devSignInButton: 'Test sign-in',
  devSignInFailed: 'Test sign-in failed. Is the account service running?',

  nicknameLabel: 'Nickname',
  nicknameHelp: 'The name shown at the table. Up to {max} characters.',
  nicknameSave: 'Save nickname',
  nicknameSaved: 'Nickname saved.',
  nicknameProblems: {
    empty: 'Enter a nickname.',
    'too-long': 'A nickname has at most {max} characters.',
    unchanged: 'The nickname is the same as before.',
  },
  nicknameInvalid: 'That nickname cannot be used. Try another one.',
  nicknameOfferTitle: 'Use “{name}” as your nickname?',
  nicknameOfferBody: 'This is the name you used as a guest on this device.',
  nicknameOfferUse: 'Use this name',
  nicknameOfferSkip: 'No, thanks',

  avatarTitle: 'Avatar',
  avatarNone: 'No avatar yet. The first letters of your nickname are shown instead.',

  signOut: 'Sign out',
  signOutFailed: 'Could not sign out. Please try again.',
  signedOutNote: 'Signed out. You are playing as a guest.',

  dangerTitle: 'Delete account and data',
  dangerBody:
    'Deletes your account, nickname, avatar and sign-in sessions. Games you played are kept but no longer linked to you. This cannot be undone.',
  dangerStart: 'Delete account…',
  dangerConfirmTitle: 'Permanently delete this account?',
  dangerConfirm: 'Delete permanently',
  dangerCancel: 'Keep my account',
  deleting: 'Deleting…',
  deleteFailed: 'The account could not be deleted yet. Nothing was lost; please try again.',
  deletedNote: 'Your account and data were deleted. You are playing as a guest.',

  privacyLink: 'Privacy and your data',
  backHome: 'Back to home',
  settingsAccountTitle: 'Account',
  settingsAccountBody: 'Sign in to remember your nickname. Optional.',
}

const COPY: Record<Lang, Copy> = { vi, en }

export function copyFor(lang: Lang): Copy {
  return COPY[lang]
}

/** Fills `{name}` style placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}

export type { Copy }
