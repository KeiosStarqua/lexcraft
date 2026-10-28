import type { Lang } from './lang'

export interface PrivacySection {
  readonly heading: string
  readonly paragraphs: readonly string[]
  readonly bullets?: readonly string[]
}

export interface PrivacyCopy {
  readonly title: string
  readonly intro: string
  readonly sections: readonly PrivacySection[]
  readonly updated: string
}

/**
 * Plain-language privacy page (plan 4.1, Q17). A draft for the owner to review,
 * not legal advice. It must stay true to what the services store; if a service
 * stores something new, change this text in the same change.
 */
const vi: PrivacyCopy = {
  title: 'Quyền riêng tư và dữ liệu',
  intro:
    'Lexcraft chơi được hoàn toàn không cần tài khoản. Trang này nói rõ điều gì được lưu nếu bạn chọn đăng nhập, và cách xoá nó đi.',
  sections: [
    {
      heading: 'Chơi như khách',
      paragraphs: [
        'Khi chơi một máy, ván chơi chỉ nằm trên thiết bị của bạn. Khi vào phòng chơi trực tuyến, máy chủ giữ ván trong bộ nhớ cho đến khi phòng đóng; biệt danh bạn nhập chỉ dùng trong phòng đó và được nhớ trên máy bạn để điền sẵn lần sau.',
      ],
    },
    {
      heading: 'Nếu bạn đăng nhập bằng Google',
      paragraphs: ['Đăng nhập là tuỳ chọn. Chúng tôi lưu:'],
      bullets: [
        'Biệt danh của bạn (lúc đầu lấy từ tên riêng trong tài khoản Google, bạn đổi được bất cứ lúc nào).',
        'Những gì Google gửi khi bạn đăng nhập và thư viện đăng nhập của chúng tôi (Better Auth) giữ lại: tên, địa chỉ e-mail và đường dẫn ảnh Google. Chúng tôi không hiện e-mail của bạn cho người chơi khác và không dùng nó để gửi thư.',
        'Phiên đăng nhập trên thiết bị của bạn (cookie), kéo dài 90 ngày và được gia hạn khi bạn quay lại.',
        'Ảnh đại diện bạn tạo (nếu có) và lịch sử các ván bạn chơi khi đã đăng nhập, gồm biệt danh của những người cùng bàn và kết quả.',
      ],
    },
    {
      heading: 'Ảnh đại diện từ ảnh chụp',
      paragraphs: [
        'Nếu bạn dùng tính năng này, ảnh chụp của bạn được gửi tới Google (Gemini API) để vẽ ra ảnh đại diện. Lexcraft không lưu ảnh chụp: nó chỉ nằm trong bộ nhớ trong lúc xử lý. Chúng tôi chỉ lưu ảnh đại diện đã tạo. Google có thể giữ một bản sao tối đa 55 ngày để phát hiện lạm dụng và không dùng nó để huấn luyện mô hình. Tính năng chỉ dành cho người từ 18 tuổi trở lên. Bạn xem lại và đồng ý trước khi gửi, và xoá ảnh đại diện bất cứ lúc nào.',
        'Trước khi gửi, ảnh được cắt vuông, thu nhỏ và gỡ thông tin ẩn (như vị trí) ngay trên máy bạn. Khách (chưa đăng nhập) cũng tạo được ảnh đại diện: mã ảnh và khoá xoá được nhớ trên máy này. Có giới hạn số lần tạo mỗi ngày.',
      ],
    },
    {
      heading: 'Cược vui giữa bạn bè',
      paragraphs: [
        'Nếu bàn của bạn thoả thuận một lời hẹn vui (ví dụ một ly bia), Lexcraft chỉ ghi lại nội dung lời hẹn và kết quả ván. Không có tiền, không có thanh toán, và Lexcraft không theo dõi việc lời hẹn có được thực hiện hay không.',
      ],
    },
    {
      heading: 'Xoá dữ liệu của bạn',
      paragraphs: [
        'Vào Tài khoản, chọn “Xoá tài khoản và dữ liệu”. Việc này xoá tài khoản, biệt danh, phiên đăng nhập và ảnh đại diện. Các ván đã chơi được giữ lại nhưng không còn gắn với bạn: tên của bạn trong đó được thay bằng “Đã xoá”. Bạn cũng có thể xoá dữ liệu trên thiết bị bằng cách xoá dữ liệu trang web trong trình duyệt.',
      ],
    },
    {
      heading: 'Không theo dõi',
      paragraphs: ['Lexcraft không dùng quảng cáo hay công cụ theo dõi của bên thứ ba. Cookie chỉ dùng để giữ phiên đăng nhập.'],
    },
  ],
  updated: 'Bản nháp, cập nhật 28/10/2026.',
}

const en: PrivacyCopy = {
  title: 'Privacy and your data',
  intro:
    'Lexcraft is fully playable without an account. This page says what is stored if you choose to sign in, and how to remove it.',
  sections: [
    {
      heading: 'Playing as a guest',
      paragraphs: [
        'In local play the game stays on your device. In an online room the server keeps the game in memory until the room closes; the nickname you type is used only in that room and is remembered on your device to prefill next time.',
      ],
    },
    {
      heading: 'If you sign in with Google',
      paragraphs: ['Signing in is optional. We store:'],
      bullets: [
        'Your nickname (first taken from the given name on your Google account; you can change it any time).',
        'What Google sends when you sign in and our sign-in library (Better Auth) keeps: your name, e-mail address and Google photo link. We do not show your e-mail to other players and do not use it to send mail.',
        'A sign-in session on your device (a cookie), valid for 90 days and renewed when you come back.',
        'The avatar you create (if any) and the history of games you played while signed in, including the nicknames of the people at your table and the result.',
      ],
    },
    {
      heading: 'Avatar from a selfie',
      paragraphs: [
        'If you use this feature, your photo is sent to Google (Gemini API) to draw the avatar. Lexcraft does not keep the photo: it only lives in memory while it is processed. We store only the avatar that was made. Google may keep a copy for up to 55 days to detect abuse and does not use it to train models. The feature is for people aged 18 or older. You review and agree before anything is sent, and you can delete the avatar at any time.',
        'Before it is sent, the photo is cropped square, shrunk and stripped of hidden data (such as location) on your device. Guests (not signed in) can make an avatar too: its id and delete key are remembered on this device. There is a daily limit on tries.',
      ],
    },
    {
      heading: 'Friendly bets between friends',
      paragraphs: [
        'If your table agrees a friendly bet (for example a beer), Lexcraft only records the text of the agreement and the game result. There is no money and no payment, and Lexcraft does not track whether the bet was carried out.',
      ],
    },
    {
      heading: 'Delete your data',
      paragraphs: [
        'Open Account and choose “Delete account and data”. This removes your account, nickname, sessions and avatar. Games you played are kept but no longer linked to you: your name in them is replaced with “Đã xoá” (deleted). You can also clear data on your device by clearing the site data in your browser.',
      ],
    },
    {
      heading: 'No tracking',
      paragraphs: ['Lexcraft uses no ads and no third-party trackers. Cookies only keep your sign-in session.'],
    },
  ],
  updated: 'Draft, updated 28 Oct 2026.',
}

export function privacyCopyFor(lang: Lang): PrivacyCopy {
  return lang === 'vi' ? vi : en
}
