# Venue script: Lexcraft at the table (Beer House pilot)

One page for the owner and floor staff. Draft for Keios's review; not legal advice. Technical QR steps are in `docs/venue-qr.md`.

## What it is

Two guests, each on their own phone, play a word game at the table. They scan a QR, type a nickname and play. No account, no download, no payment. An account (Google) and a selfie avatar are optional extras the guest can skip.

## Where the QR sits

- One QR per table, on a table-top stand or sticker, printed at 7 × 7 cm or more, black on white, with the table label (`T07`) in plain text under it. Print and check them with `docs/venue-qr.md`.
- Caption (Vietnamese first): "Quét để chơi Lexcraft với bạn cùng bàn" / "Scan to play Lexcraft with a friend". Small print: "Chỉ cần một biệt danh." / "Only a nickname."
- Keep the QR clear of wet rings and glare. Replace a scuffed sticker; it never expires, so the same sticker works every night.
- Do not move a sticker to another table. The label is how a game is tied to a table.

## What staff say

- "Quét mã QR trên bàn để chơi game chữ với bạn cùng bàn. Chỉ cần gõ biệt danh." (Scan the QR on the table to play a word game with your friend. Just type a nickname.)
- "Hai người, mỗi người một điện thoại." (Two people, one phone each.)
- If asked about sign-in: "Không cần đăng nhập. Đăng nhập chỉ để nhớ biệt danh và lịch sử." (No sign-in needed. It only remembers your nickname and history.)
- If asked about the treat: "Hai bạn có thể tự thỏa thuận một món nhỏ, ví dụ ly nước. Tùy các bạn, không bắt buộc." (You two may agree on a small treat, for example a drink. Up to you, not required.)
- If a phone opens the link inside Zalo or Facebook: "Bấm ba chấm, chọn Mở bằng trình duyệt." (Tap the three dots, choose Open in browser.) Guests can still play in the in-app browser; only Google sign-in needs the real browser.

## What staff do not say

- Never "cược tiền", "đánh cược", "ăn tiền", "thua phải uống" or anything that ties money, stakes, prizes or drinking to the result.
- Never push or require the treat. It is voluntary, an alcohol-free choice is always fine, and nobody has to agree. The game offers it as "Chơi vui có thỏa thuận" (a friendly agreement).
- Never promise that Lexcraft checks, collects or enforces the treat. It records the agreement and shows a reminder; the venue and the players handle the rest themselves. Staff do not settle disputes about it.
- Never ask for a phone number, a photo or an account at the table.
- Never describe it as Scrabble or use that brand.
- Do not offer the treat to anyone who looks under 18. The create form asks guests to tick "I am 18 or older"; that tick is a soft check, not an age verification.

## Selfie avatar (only when switched on)

Off at launch (stock avatars only). If it is switched on later: it is optional, the guest sees which provider receives the photo and agrees first, the photo is not kept, and they can delete the avatar any time. Staff never take or handle a guest's photo.

## During the night

- If a game stops because a guest left, the other player can tap "End game" after the guest has been away for 5 minutes. It closes with no winner.
- If a phone loses signal, the guest reopens the same link; the game reconnects them to their seat while the room is open.
- Wi-Fi: guests can use their own data. Venue Wi-Fi is fine if `lexcraft.openfarmgroup.com` is reachable.
- Rooms live in the server's memory. **Do not redeploy the rooms server during opening hours**: it ends every live game.

## If something breaks

- Sign-in or avatar area says unavailable: carry on, guests still play.
- "Open rooms" is empty or the page will not load: check `https://lexcraft.openfarmgroup.com/api/healthz` and `/api/account/healthz` (both return `ok`), then tell the developer.
- Anything a guest reports about their data: the privacy page is `/privacy`; deleting an account is in `/account`.

## Before the first night (Keios)

1. Scan a printed QR with two phones (section "Check before a night" in `docs/venue-qr.md`).
2. Play one game on two real phones (Android Chrome, iOS Safari) and read the privacy page.
3. Review the privacy copy and the Friendly Bet wording with the venue and counsel. They are drafts.
