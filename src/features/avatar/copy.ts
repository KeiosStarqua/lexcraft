import type { Lang } from '@/features/account/lang'

/** Tries per signed-in user per day (plan 4.3, Q6); the copy below says this number and a test pins them together. */
export const DAILY_USER_TRIES = 5

/**
 * Avatar studio copy in Vietnamese (primary, the pilot is a Vietnamese pub) and
 * English. A draft for Keios, not legal advice. The consent points must stay
 * true to what `account/avatar` and the provider do: they name Google (Gemini
 * API), say the selfie is not kept, the 55-day abuse retention, no training,
 * 18+, and the daily limit. Change them together with the provider.
 */
const vi = {
  studioTitle: 'Ảnh đại diện',
  studioDescription: 'Một ảnh tròn nhỏ hiện cạnh tên bạn ở bàn chơi. Không bắt buộc.',
  currentLabel: 'Ảnh đại diện hiện tại',
  noAvatar: 'Chưa có ảnh đại diện. Chữ cái đầu của biệt danh được dùng thay.',
  guestNote: 'Bạn đang chơi như khách: ảnh được nhớ trên máy này. Đăng nhập ở trang Tài khoản để giữ ảnh khi đổi máy.',
  loading: 'Đang tải…',
  serviceDownTitle: 'Ảnh đại diện tạm thời không dùng được',
  serviceDownBody: 'Bạn vẫn chơi bình thường. Thử lại sau ít phút.',
  retry: 'Thử lại',
  back: 'Quay lại',
  backToAccount: 'Về trang Tài khoản',

  makeFromPhoto: 'Tạo từ ảnh selfie',
  pickStock: 'Chọn avatar có sẵn',
  generationOff: 'Tạo ảnh từ selfie chưa được bật. Bạn vẫn chọn được avatar có sẵn.',
  quotaNote: 'Mỗi ngày có giới hạn số lần tạo: 5 lần cho mỗi tài khoản.',

  removeStart: 'Xoá ảnh đại diện…',
  removeConfirm: 'Xoá ảnh đại diện này?',
  removeYes: 'Xoá',
  removeKeep: 'Giữ lại',
  removing: 'Đang xoá…',
  removeFailed: 'Chưa xoá được. Không có gì bị mất, thử lại nhé.',
  saved: 'Đã đặt làm ảnh đại diện.',
  saveFailed: 'Chưa lưu được ảnh đại diện. Thử lại nhé.',
  saving: 'Đang lưu…',

  consentTitle: 'Trước khi gửi ảnh',
  consentIntro: 'Hãy đọc kỹ trước khi tiếp tục. Chưa có gì được gửi đi cho đến khi bạn đồng ý và bấm gửi.',
  consentPoints: [
    'Ảnh selfie chỉ dùng để tạo avatar. Lexcraft không lưu ảnh của bạn: ảnh chỉ nằm trong bộ nhớ lúc xử lý, và chúng tôi chỉ lưu avatar đã tạo.',
    'Ảnh được gửi tới Google (Gemini API) để vẽ avatar. Google có thể giữ một bản sao tối đa 55 ngày để phát hiện lạm dụng và không dùng ảnh để huấn luyện mô hình.',
    'Chỉ dành cho người từ 18 tuổi trở lên, và chỉ dùng ảnh của chính bạn.',
    'Bạn xoá avatar bất cứ lúc nào. Có giới hạn số lần tạo mỗi ngày (5 lần cho mỗi tài khoản).',
  ],
  consentPhotoLabel: 'Tôi đồng ý gửi ảnh của mình tới Google (Gemini API) để tạo avatar, theo nội dung trên.',
  consentAgeLabel: 'Tôi từ 18 tuổi trở lên.',
  consentAgeKnown: 'Bạn đã xác nhận từ 18 tuổi trở lên.',
  consentNeedPhoto: 'Hãy tích ô đồng ý để tiếp tục.',
  consentNeedAge: 'Hãy xác nhận bạn từ 18 tuổi trở lên để tiếp tục.',
  consentContinue: 'Đồng ý và chọn ảnh',
  consentCancel: 'Không, quay lại',
  consentPrivacy: 'Quyền riêng tư và dữ liệu',

  pickTitle: 'Chọn ảnh selfie',
  pickHint: 'Chọn ảnh rõ mặt, đủ sáng, chỉ một người.',
  takePhoto: 'Chụp ảnh',
  chooseFile: 'Chọn ảnh từ máy',
  cameraFallback: 'Nếu máy ảnh không mở được hoặc bạn không cho phép dùng máy ảnh, hãy chọn một ảnh có sẵn trong máy.',
  pickErrors: {
    'not-image': 'Tệp này không phải ảnh.',
    'too-big': 'Ảnh quá lớn (tối đa 25 MB).',
    'too-small': 'Ảnh quá nhỏ. Hãy chọn ảnh lớn hơn.',
    decode: 'Không đọc được ảnh này. Thử ảnh JPEG, PNG hoặc WebP khác.',
    encode: 'Không xử lý được ảnh này. Thử ảnh khác.',
  },

  cropTitle: 'Cắt ảnh vuông',
  cropHelp: 'Đưa mặt vào giữa vòng tròn. Ảnh được cắt vuông, thu nhỏ và gỡ thông tin ẩn (như vị trí) ngay trên máy bạn trước khi gửi.',
  cropPreview: 'Khung cắt ảnh vuông',
  zoom: 'Phóng to',
  panX: 'Dịch sang trái hoặc phải',
  panY: 'Dịch lên hoặc xuống',
  cropSend: 'Gửi tới Google và tạo avatar',
  cropOther: 'Chọn ảnh khác',
  preparing: 'Đang xử lý ảnh…',

  uploading: 'Đang gửi ảnh…',
  pending: 'Đang vẽ avatar… thường mất vài giây đến nửa phút.',
  cancel: 'Huỷ',
  timeoutTitle: 'Lâu hơn dự kiến',
  timeoutBody: 'Avatar vẫn có thể xong. Kiểm tra lại, hoặc quay lại và thử sau.',
  checkAgain: 'Kiểm tra lại',
  offlineBefore: 'Không có kết nối mạng. Ảnh chưa được gửi đi. Kết nối lại rồi thử lại.',
  offlineWaiting: 'Mất kết nối khi đang chờ. Avatar vẫn có thể xong: kết nối lại rồi kiểm tra lại.',
  failedMessages: {
    failed: 'Chưa tạo được avatar từ ảnh này. Lần này không bị tính vào giới hạn. Thử ảnh khác hoặc chọn avatar có sẵn.',
    gone: 'Quá trình tạo bị gián đoạn. Thử lại nhé.',
    invalid: 'Ảnh này không dùng được. Thử một ảnh khác.',
    error: 'Có lỗi xảy ra. Thử lại sau, hoặc chọn avatar có sẵn.',
    unavailable: 'Tạo avatar từ ảnh đang tạm tắt. Chọn một avatar có sẵn.',
    busy: 'Nhiều người đang tạo avatar. Đợi một lát rồi thử lại.',
  },
  quotaMessages: {
    user: 'Bạn đã dùng hết lượt tạo avatar hôm nay (5 lần mỗi tài khoản mỗi ngày). Chọn một avatar có sẵn, hoặc thử lại vào ngày mai.',
    guest: 'Máy hoặc mạng này đã dùng hết lượt tạo avatar hôm nay. Chọn một avatar có sẵn, hoặc thử lại vào ngày mai.',
    global: 'Hôm nay hệ thống đã tạo đủ avatar. Chọn một avatar có sẵn, hoặc thử lại vào ngày mai.',
  },

  previewTitle: 'Avatar của bạn',
  previewHelp: 'Hài lòng chứ? Dùng ảnh này, tạo lại hoặc bỏ đi.',
  previewAlt: 'Avatar mới tạo',
  useThis: 'Dùng ảnh này',
  regenerate: 'Tạo lại (tốn thêm một lượt)',
  discard: 'Bỏ ảnh này',

  stockTitle: 'Avatar có sẵn',
  stockHelp: 'Không cần ảnh của bạn.',
  stockLoading: 'Đang tải avatar có sẵn…',
  stockFailed: 'Không tải được avatar có sẵn.',
  stockItem: 'Dùng avatar có sẵn số {n}',

  attachTitle: 'Ảnh đại diện từ lúc chơi khách',
  attachBody: 'Bạn đã có một ảnh đại diện trên máy này khi chưa đăng nhập. Gắn nó vào tài khoản của bạn?',
  attachUse: 'Gắn vào tài khoản',
  attachDiscard: 'Xoá ảnh đó',
  attachFailed: 'Chưa gắn được ảnh này. Bạn có thể xoá nó hoặc thử lại.',

  entryTitle: 'Ảnh đại diện',
  entryCreate: 'Tạo ảnh đại diện',
  entryChange: 'Đổi ảnh đại diện',
}

type Copy = typeof vi

const en: Copy = {
  studioTitle: 'Avatar',
  studioDescription: 'A small round picture next to your name at the table. Optional.',
  currentLabel: 'Current avatar',
  noAvatar: 'No avatar yet. The first letters of your nickname are shown instead.',
  guestNote: 'You are playing as a guest: the avatar is remembered on this device. Sign in on the Account page to keep it on other devices.',
  loading: 'Loading…',
  serviceDownTitle: 'Avatars are temporarily unavailable',
  serviceDownBody: 'You can keep playing as usual. Try again in a few minutes.',
  retry: 'Try again',
  back: 'Back',
  backToAccount: 'Back to Account',

  makeFromPhoto: 'Create from a selfie',
  pickStock: 'Pick a ready-made avatar',
  generationOff: 'Creating an avatar from a selfie is not turned on. You can still pick a ready-made avatar.',
  quotaNote: 'There is a daily limit on tries: 5 per account.',

  removeStart: 'Remove avatar…',
  removeConfirm: 'Remove this avatar?',
  removeYes: 'Remove',
  removeKeep: 'Keep it',
  removing: 'Removing…',
  removeFailed: 'Could not remove it. Nothing was lost; please try again.',
  saved: 'Set as your avatar.',
  saveFailed: 'Could not save your avatar. Please try again.',
  saving: 'Saving…',

  consentTitle: 'Before your photo is sent',
  consentIntro: 'Please read this before you continue. Nothing is sent until you agree and press send.',
  consentPoints: [
    'Your selfie is used only to make the avatar. Lexcraft does not keep your photo: it only lives in memory while it is processed, and we store only the avatar that was made.',
    'The photo is sent to Google (Gemini API) to draw the avatar. Google may keep a copy for up to 55 days to detect abuse, and does not use it to train models.',
    'For people aged 18 or older only, and only a photo of yourself.',
    'You can delete the avatar at any time. There is a daily limit on tries (5 per account).',
  ],
  consentPhotoLabel: 'I agree to send my photo to Google (Gemini API) to make an avatar, as described above.',
  consentAgeLabel: 'I am 18 or older.',
  consentAgeKnown: 'You already confirmed you are 18 or older.',
  consentNeedPhoto: 'Tick the agreement box to continue.',
  consentNeedAge: 'Confirm that you are 18 or older to continue.',
  consentContinue: 'Agree and choose a photo',
  consentCancel: 'No, go back',
  consentPrivacy: 'Privacy and your data',

  pickTitle: 'Choose a selfie',
  pickHint: 'Pick a clear, well-lit photo with only you in it.',
  takePhoto: 'Take a photo',
  chooseFile: 'Choose a photo from this device',
  cameraFallback: 'If the camera does not open or you did not allow it, choose an existing photo from this device instead.',
  pickErrors: {
    'not-image': 'That file is not a picture.',
    'too-big': 'That photo is too large (25 MB at most).',
    'too-small': 'That photo is too small. Choose a larger one.',
    decode: 'This photo could not be read. Try another JPEG, PNG or WebP photo.',
    encode: 'This photo could not be processed. Try another one.',
  },

  cropTitle: 'Crop to a square',
  cropHelp: 'Put your face in the middle of the circle. The photo is cropped square, shrunk and stripped of hidden data (such as location) on your device before it is sent.',
  cropPreview: 'Square crop frame',
  zoom: 'Zoom',
  panX: 'Move left or right',
  panY: 'Move up or down',
  cropSend: 'Send to Google and make the avatar',
  cropOther: 'Choose another photo',
  preparing: 'Preparing the photo…',

  uploading: 'Sending the photo…',
  pending: 'Drawing your avatar… this usually takes a few seconds up to half a minute.',
  cancel: 'Cancel',
  timeoutTitle: 'Taking longer than expected',
  timeoutBody: 'The avatar may still finish. Check again, or go back and try later.',
  checkAgain: 'Check again',
  offlineBefore: 'No network connection. The photo was not sent. Reconnect and try again.',
  offlineWaiting: 'The connection dropped while waiting. The avatar may still finish: reconnect and check again.',
  failedMessages: {
    failed: 'We could not make an avatar from this photo. This try does not count against your limit. Try another photo or pick a ready-made avatar.',
    gone: 'The avatar was interrupted. Please try again.',
    invalid: 'This photo cannot be used. Try another one.',
    error: 'Something went wrong. Try again later, or pick a ready-made avatar.',
    unavailable: 'Creating avatars from a photo is switched off for now. Pick a ready-made avatar.',
    busy: 'Many avatars are being made right now. Wait a moment and try again.',
  },
  quotaMessages: {
    user: 'You have used all of today’s avatar tries (5 per account per day). Pick a ready-made avatar, or try again tomorrow.',
    guest: 'This device or network has used all of today’s avatar tries. Pick a ready-made avatar, or try again tomorrow.',
    global: 'Avatar creation has reached its limit for today. Pick a ready-made avatar, or try again tomorrow.',
  },

  previewTitle: 'Your avatar',
  previewHelp: 'Happy with it? Use it, make another, or throw it away.',
  previewAlt: 'The new avatar',
  useThis: 'Use this',
  regenerate: 'Make another (uses one more try)',
  discard: 'Throw it away',

  stockTitle: 'Ready-made avatars',
  stockHelp: 'No photo of you needed.',
  stockLoading: 'Loading ready-made avatars…',
  stockFailed: 'Could not load the ready-made avatars.',
  stockItem: 'Use ready-made avatar {n}',

  attachTitle: 'Avatar from your guest play',
  attachBody: 'You made an avatar on this device before signing in. Attach it to your account?',
  attachUse: 'Attach to my account',
  attachDiscard: 'Delete it',
  attachFailed: 'Could not attach it. You can delete it or try again.',

  entryTitle: 'Avatar',
  entryCreate: 'Create an avatar',
  entryChange: 'Change avatar',
}

const COPY: Record<Lang, Copy> = { vi, en }

export function avatarCopyFor(lang: Lang): Copy {
  return COPY[lang]
}

export type AvatarCopy = Copy
