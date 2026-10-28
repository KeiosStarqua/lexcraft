# src/features/rooms

## Purpose

Client of the temporary demo rooms (Beer House pilot; plan R3, `docs/plans/2026-10-27-demo-room-join.md`, `DESIGN.md` "Temporary demo rooms"): Rooms list/create (S1), Lobby (S2), online Play (S3), Over (S4). Removable as a unit (plan 12.3). It adds no game rule: the server (`server/`) is authoritative and this code only stages a turn, sends it and renders the next `RoomView`.

## Ownership

- `rooms-page.tsx` (S1: venue/table chip, nickname + "no personal data" line, polled open-room list, Create with language and seats, "Have a code?", Rejoin), `room-page.tsx` (`/rooms/$code`: nickname gate for invite links, session, lobby/play/closed/failed screens), `lobby.tsx` (S2), `lobby-seats.tsx` (the seat list: avatar chip per seat, initials when a player has none; fixed 32 px, so a late image never moves a row), `online-game.tsx` (S3/S4 on the shared Phaser board, plus the Q3 "End game" bar), `rooms-layout.tsx` (`/rooms` shows S1 or its child route)
- `room-client.ts` (framework-free connection: join with stored token, heartbeat, backoff reconnect, probe, busy/error state), `use-room-connection.ts` (React hook; reconnects on `online` and when the tab is visible), `transport.ts` (`RoomTransport` seam + same-origin WebSocket), `fake-transport.ts` (in-memory room server on the R1 core; tests and offline UI only, not imported by shipped code; `verifyTicket` makes it check tickets like the real server, without it tickets are ignored), `server-frame.ts`, `backoff.ts`
- `viewer-session.ts` (pure viewer adapter: `RoomView` to `PlaySession`/`GameState`, `onlineReducer` staging, Q3 `awayPlayers`, `tableAvatars`: avatar id per table-game player for the score bar and game over), `commit.ts` (staged turn to `place`/`exchange`/`pass`), `storage.ts` (`lexcraft.rooms.*` keys: nickname, token per code, last room, per-tab join intent), `labels.ts`, `search-schema.ts` (`venue`, `table`; invalid labels are dropped), `api.ts` (`GET`/`POST /api/rooms`, plus `fetchRoomTicket`: `POST /api/account/ticket`, 3 s timeout, never throws), `nickname-prefill.ts` (pure: what the nickname field shows)

- `challenge/` (Friendly / Friendly Bet client, plan unit F3): `copy.ts` (vi/en text), `presets.ts`, `logic.ts` (pure: form validation, agree mapping, Start reason, result reminder, error text), `challenge-fields.tsx` (create form and host edit), `lobby-panel.tsx` (proposal, who agreed, Đồng ý, host edit), `result-reminder.tsx`, `use-age-affirmation.ts`, `challenge.test.ts` (helpers, copy guard, full flows against the fake server). The room client has `proposeChallenge` / `agree`; `api.ts` sends `challenge` in `POST /api/rooms` and `affirmAgeOnProfile`; `storage.ts` keeps the device's 18+ tick (`lexcraft.rooms.age18`).

## Local Contracts

- Friendly Bet is room administration (plan 4.2): the client only proposes, agrees and shows the server's `RoomView.challenge`; it never decides an outcome or a winner and never asks whether a treat happened. Plain Friendly adds no element, step or request field. No text in `challenge/copy.ts` or `presets.ts` may mention money, payment, wagering or the other game (the one required voluntary line may say Lexcraft does not handle money); `challenge.test.ts` fails otherwise. Copy language comes from `features/account/lang` (`useLang`); the older Lobby, Rooms and Play text is still English only.

- Identity (Beer House Phase 1, unit A4; all optional, a guest is never blocked): when the visitor is not known to be a guest, `room-page.tsx` passes `RoomClient` a `ticketSource` (`fetchRoomTicket`; a known guest or a down account service skips it). Only a new seat asks for a ticket: with a stored seat token the client sends no ticket and asks for none. A failed request is retried once after `TICKET_RETRY_MS`, then the join goes out without a ticket (guest). A `ticket-invalid` answer (the socket stays open) fetches one fresh ticket, then falls back to a guest `join`; it is never a fatal error. A guest's own avatar id (`lexcraft.avatar.guest`, written by `features/avatar`, read-only here) rides along as `avatarId`. The nickname field is prefilled from the profile for a signed-in player and from the last room otherwise, and text the player typed is never overwritten (`typed` stays `null` until they edit). The user id, ticket and avatar record's delete key never reach a view, a log or `localStorage` of this feature.

- Wire types, limits and `viewFor` come from `@/core` (`src/core/rooms`, frozen); do not change them here. Server frames are parsed by `server-frame.ts` (core parses client frames only).
- The client never applies a move. `play`, `exchange` and `pass` are not dispatched to `sessionReducer` online; `commit.ts` builds the message and the server `error` is the authority (shown in `StatusLine`). Staging cases are reused unchanged and only run on the viewer's turn.
- `viewer-session.ts` must never put another seat's rack or bag letters in the adapted game (the bag is blank placeholders); a test pins it.
- Presentational reuse from `features/play` (`ScoreBar`, `StatusLine`, `RackPanel`, `GameOverPanel`, `sessionReducer`) goes through optional props only; `/play` must render and behave as before (`session.test.ts` unmodified).
- Avatars (plan unit V3) are display only: the lobby, the score bar and game over read `players[].avatar` (a public id; never a user id) through `Avatar` from `features/avatar` and pass `avatars` as an optional prop; no avatar means initials. `avatars.test.tsx` pins both cases.
- Seat tokens are secret: only in `localStorage` under `lexcraft.rooms.token.<code>`, never logged or put in a URL.
- Rooms need a connection and say so; local play, New Game and the editor stay offline. UI follows the root rules (44 px targets, labelled controls, Phosphor only, plain-language errors, no Scrabble wording).

## Work Guidance

- Develop the UI without the server by passing `createFakeRoomServer().transport` to `RoomPage` / `useRoomConnection`; with the server run `bun run rooms:dev` and `bun run dev` (Vite proxies `/api`, websockets included, to `127.0.0.1:3021`).
- Rooms-server behaviour (limits, origins, expiry) belongs to `server/`, not here.

## Verification

- `bun test src/features/rooms` (pure helpers, identity in `room-identity.test.ts`, viewer adapter, commit mapping, reconnect/backoff/heartbeat and full games against the fake room server), plus `bun run typecheck` and `bun run build`.

## Child DOX Index

No child docs.
