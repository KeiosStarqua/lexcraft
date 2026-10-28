# Plan: Beer House Phase 1, remaining work (accounts, Friendly Bet, selfie avatar)

Status: **Proposed.** Keios said "implement everything now" on 2026-10-28; every open question in section 9 has a default that applies unless Keios answers otherwise. No product code exists for this plan yet.
Date: 2026-10-28. Owner: Keios. Baseline: `main` after multi-mode Units A–E and the temporary demo rooms (R0–R6), HEAD `a574b48`.
Issues (itsaplan, project LEXC): LEXC-11 research brief (committed with this plan), LEXC-16 Better Auth + Google sign-in, LEXC-12 Friendly / Friendly Bet, LEXC-15 AI selfie avatar.

## 1. Goals and non-goals

Settled context (not reopened): the primary goal is customer engagement (Hướng B, `docs/research/2026-10-27-beer-house.md`); the Beer House experience sits above the rule packs; dual-phone rooms are shipped; the real-phone venue pilot is a human task; Lexcraft is not Scrabble; stack is TypeScript, TanStack, Phaser board, bun.

Goals:

1. **LEXC-16 Accounts.** Optional sign-in with Google through **Better Auth** (no custom auth layer). A signed-in customer keeps nickname, avatar and Friendly Bet history across visits, on the server. Guests who join by table QR are never blocked and never asked to sign in.
2. **LEXC-12 Friendly / Friendly Bet.** In an online room the host picks *Friendly* or *Friendly Bet* (a free-text social agreement such as "loser treats winner a drink"). Both players agree before the game starts. When the game ends the result screen reminds both players what was agreed, and the server stores the match and the agreement durably. Lexcraft records the agreement; it does not move money, confirm that anything was bought, or touch the rules engine.
3. **LEXC-15 Selfie avatar.** A customer takes a selfie, an AI turns it into an avatar in **one fixed house style** (same look for everyone), and the avatar shows in rooms (lobby seat, score bar, game over). Guests can do it; signing in keeps the avatar for the next visit.
4. Keep every existing path working: local pass-and-play, the offline PWA, the editor, and QR table join (`/rooms?venue=...&table=...`).

Non-goals (each needs its own plan):

- Money, escrow, payouts, odds, "bet" wording that implies gambling, fulfilment tracking ("they bought the beer"), alcohol-based scoring or streaks. Nothing here enters `src/core/packs`.
- Forced login, email/password, other providers than Google, anonymous accounts, account linking beyond what Better Auth does by default, 2FA.
- Friendly Bet in local (offline) pass-and-play. It needs the server, so it exists in online rooms only.
- Bets for 3–4 player rooms (Friendly Bet is exactly 2 seats; section 9, Q9).
- Venue admin, `/v/:slug` landing, analytics dashboards, House Challenge, discounts, leaderboards, rematch/share (research Phase 2).
- Several avatar styles, a style picker, user-written image prompts, avatar editing, avatar marketplace or payment.
- AI opponents, multi-instance scale-out, native apps, languages beyond en and vi.
- The real-phone venue run. Unit Z prepares the script; a human runs it.

## 2. Baseline facts this plan relies on

Verified on 2026-10-28 unless noted:

- Rooms server (`server/`): Bun HTTP + WebSocket on `127.0.0.1:3021`, in-memory rooms, **no secrets, no outbound calls, no dependencies, read-only container, 128 MiB** (`server/AGENTS.md`, `deploy/rooms.compose.yaml`). Wire protocol v1 and `RoomView` live in `src/core/rooms` and are frozen by R1; additive optional fields are the only change this plan makes (A4, F1).
- A seat has a nickname and a secret seat token in `localStorage`; there is no user identity. `POST /api/rooms` and the WS `join` carry a nickname only.
- Edge: host Caddy sends `/api/*` to `127.0.0.1:3021` and everything else to `127.0.0.1:3020` (`deploy/caddy/lexcraft.caddy`). The service worker already denies `/api/` from the shell fallback (`scripts/build-sw.ts`, `navigateFallbackDenylist`). Vite dev proxies `/api` to 3021.
- Deploy: `./deploy.sh -y` → `scripts/komodo-deploy.sh` (two stacks today). Secrets pattern already used on OpfaOS by other products: a host env file such as `/etc/komodo/<stack>.env` read through compose `env_file`, so no secret goes through Komodo or git (`opfa-aws-manage/tools/opfa-deploy/AGENTS.md`, `kon-emailengine`).
- **Port `3022` is free on OpfaOS** (read-only `ss -ltn` over SSH today: 3020, 3021, 3030, 3040, 3041 and others are bound on `127.0.0.1`; no 3022). Keios adds the claim to `opfa-aws-manage/resources/ec2.md`.
- Better Auth (docs show 1.7.14 as latest today; pin the exact latest at implementation time): supports `bun:sqlite` directly (`database: new Database(...)`), has a built-in Google provider (needs `baseURL`; redirect URI `<origin>/api/auth/callback/google`), supports `additionalFields` and programmatic migrations (`getMigrations(auth.options)`) with the built-in Kysely adapter.
- Google rejects OAuth requests from embedded webviews (`disallowed_useragent`, enforced since 2021-09-30). Zalo, Facebook/Messenger and similar in-app browsers are webviews. This matters because Vietnamese guests often scan QR codes inside those apps.
- Gemini image generation (`gemini-2.5-flash-image`) is listed at about US$0.039 per image on the Gemini API, input billed separately (Google developers blog; re-check at V0, since newer image models and prices exist).
- Existing helpers to reuse: `sanitizeNickname` / `uniqueNickname` (`src/core/rooms/nickname.ts`), `createBrowserStore` (`src/features/rooms/storage.ts`), the CSPRNG `Random` (`server/random.ts`), one-line JSON logger (`server/logger.ts`).

## 3. Architecture

### 3.1 Where each piece lives

```
Browser (PWA)                    Caddy (lexcraft.openfarmgroup.com)         OpfaOS (127.0.0.1 only)
 /rooms, /play, /editor  ------> /api/auth/*, /api/account/*  ----------->  lexcraft-account :3022  (NEW)  Better Auth + SQLite
 sign-in, /account, /avatar      /api/rooms*, /api/healthz     ----------->  lexcraft-rooms   :3021  (existing, in-memory rooms)
 same-origin cookies, no CORS    everything else               ----------->  lexcraft         :3020  (static PWA, nginx)

lexcraft-rooms --(docker network lexcraft-net, bearer token)--> lexcraft-account   (match records only)
```

- **New service `account/`** (Bun, stack `lexcraft-account`, port 3022, SQLite). It owns Better Auth, the profile, match records and avatars. It is **not** inside `server/`: the rooms server is temporary, removable, secret-free, and redeploying it ends live games, while accounts are durable and need secrets. Deploying accounts never ends a game, and removing rooms later never touches accounts.
- **Rooms stay authoritative for games** and stay usable with the account service down. Identity is optional input to rooms, never a dependency.
- **PWA** talks to the account service same-origin (cookies are first party; no CORS). The Better Auth client is the `better-auth` package's client entry, wrapped once in `src/shared/auth/`. Sign-in uses the full-page redirect flow. Offline: every account feature degrades to guest mode and says so; local play never needs the network.
- **Pure contracts in `src/core/account/`** (types, validators, ticket codec, match-record shape, avatar-id format) are imported by `account/`, `server/` and the client, so the three cannot drift. Core stays UI- and framework-free; HMAC is behind a port with a Web Crypto adapter in each service.

### 3.2 Identity and the room ticket

- Signed-in client calls `POST /api/account/ticket`. The account service returns a **60-second HMAC-signed ticket** `v1.<base64url(payload)>.<sig>` with payload `{ uid, avatar, exp }`. The client adds it to the WS `join` message (`ticket`, optional).
- The rooms server verifies the ticket with the shared `ACCOUNT_TICKET_SECRET` (no network call). A valid ticket binds the seat to `uid` (server-side only; **never** sent to other seats) and supplies the seat's avatar id. An invalid or expired ticket is refused with `ticket-invalid`; the client fetches a fresh one once, then falls back to a guest join.
- The nickname on a seat is whatever the player typed (prefilled from the profile). The ticket proves identity, not the name.
- A guest joins exactly as today. A guest may send `avatarId` in `join` (format-checked only) to show a guest avatar. A signed-in seat ignores it and uses the ticket's avatar.
- `RoomView.players[]` gains `avatar: string | null` (an avatar id). It never carries `uid`, email or token.

### 3.3 Recording a match

- When a room finishes (`completed`), is ended by a player (Q3 End game, `ended`) or expires while playing (`expired`), the rooms server builds a `MatchRecordInput` (pure builder in `src/core/rooms`) and `POST`s it to `http://lexcraft-account:3022/api/account/internal/matches` with `Authorization: Bearer ACCOUNT_INTERNAL_TOKEN`. The key is the room id, so a retry never duplicates.
- Retry in memory (5 s, 30 s, 2 min), then log `account-record-dropped` and give up. This is the one accepted loss window (account service down for more than ~3 minutes after a game); it is logged, and the Friendly Bet reminder on the players' screens does not depend on it.
- `/api/account/internal/*` is answered `404` by Caddy and additionally needs the bearer token; the account service listens on `127.0.0.1:3022` (host) and on `lexcraft-net` (rooms).
- The record carries `userId` for ticketed seats and `null` for guests. Guest rows are stored (the data is on the system, not on a device) but cannot be shown back to anyone without an account.

### 3.4 Database: SQLite via `bun:sqlite`

| Option | Verdict |
| --- | --- |
| **SQLite file in a Docker named volume** (`lexcraft-account-data` mounted at `/data`, WAL, one writer process) | **Chosen.** Better Auth supports it natively; no new AWS resource, no network hop, no ops; one EC2 and one writer fit the pilot. A `COPY --chown` placeholder in the image gives the volume the non-root owner on first creation, so deploy needs no host-side `mkdir`. |
| RDS / Postgres on OpfaOS | Rejected for Phase 1: new resource or container, credentials, backups, memory on a shared `t4g.large`, for a few thousand rows. Better Auth can move to Postgres later; our own tables are plain SQL. |
| Cloudflare D1 / Turso | Rejected: a second platform and vendor for a Bun service that is not on Workers. |

- Better Auth creates its tables (`user`, `session`, `account`, `verification`) through `getMigrations` at startup. Lexcraft's own tables use numbered SQL files in `account/migrations/` applied by a tiny runner (`schema_migrations`). Numbers are reserved per unit so units never collide: `001` core (A1), `010` matches (F2), `020` avatars (V1).
- Own tables (summary; units own the exact DDL): `profile(user_id PK, nickname, avatar_id, age_affirmed_at, updated_at)`; `match_record(id, room_key UNIQUE, venue, table_label, pack_id, reward_mode, reward_text, agreed_at, reason, started_at, finished_at)`; `match_player(match_id, seat, nickname, user_id NULL, score, result)`; `avatar(id, owner_user_id NULL, style, status, consent_version, consent_at, created_at, mime, bytes BLOB, delete_key_hash)`; `avatar_usage(day, key_hash, count)` for quotas.
- Backup: the service writes a `VACUUM INTO` snapshot daily to `/data/backups` (keep 14) and `scripts/account-backup.sh` pulls the newest one over SSH to the operator laptop on demand. Off-host automation (S3) is a follow-up (Q14).

### 3.5 Secrets and environment

Secrets live only in host files `/etc/komodo/lexcraft-account.env` and `/etc/komodo/lexcraft-rooms.env` (mode 600, root), loaded by compose `env_file` (`required: false` for rooms). Nothing secret is committed, passed on argv, or sent to Komodo. `scripts/account-secrets.sh` (A2) generates the random ones once, never overwrites an existing value, and prints which keys Keios still has to paste.

| Variable | Service | Secret | Source |
| --- | --- | --- | --- |
| `BETTER_AUTH_SECRET` | account | yes | generated |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | account | secret | **Keios** (Google Cloud Console) |
| `ACCOUNT_TICKET_SECRET` | account, rooms | yes | generated, same value both sides |
| `ACCOUNT_INTERNAL_TOKEN` | account, rooms | yes | generated, same value both sides |
| `GEMINI_API_KEY` | account | yes | **Keios** (or the V0 provider) |
| `BETTER_AUTH_URL`, `ALLOWED_ORIGINS`, `PORT`, `HOST`, `DATA_DIR`, `AVATAR_PROVIDER` (`gemini`/`off`), `AVATAR_DAILY_CAP`, `ACCOUNT_INTERNAL_URL` (rooms) | account / rooms | no | in the compose file |

- Missing Google values: `GET /api/account/config` reports `{ google: false }` and the UI hides sign-in. Missing `GEMINI_API_KEY` or `AVATAR_PROVIDER=off`: the avatar studio shows "unavailable" and the stock avatars still work. Missing rooms secrets: rooms behave exactly as today. So **every unit can ship and deploy before Keios creates the Google client**.
- Google Cloud setup (Keios, once): OAuth client type *Web application*; authorized redirect URI `https://lexcraft.openfarmgroup.com/api/auth/callback/google` (plus `http://localhost:3000/api/auth/callback/google` for dev); scopes `openid email profile` only; consent screen published **In production** (testing mode caps users and expires tokens), with the `/privacy` page as the privacy-policy link and `openfarmgroup.com` as authorized domain.

### 3.6 Dev and test without Google

`bun run account:dev` runs the service on `127.0.0.1:3022` with `LEXCRAFT_DEV=1`, which registers `POST /api/account/dev/session {name}` that creates a user and a real Better Auth session cookie. The route is **not registered** unless `LEXCRAFT_DEV=1`, and the process refuses to start if `LEXCRAFT_DEV=1` and `BETTER_AUTH_URL` is not loopback (a test pins both). Integration tests mint sessions through Better Auth's internal adapter (or its test-utils plugin if the pinned version ships one; A1 checks). Vite dev proxies `/api/auth` and `/api/account` to 3022 before `/api` to 3021.

## 4. Product behavior (what the units build)

### 4.1 Sign-in and profile (LEXC-16)

- Home and Settings get one **account chip**: "Đăng nhập với Google" for guests; nickname + avatar for signed-in users. Rooms shows the same chip. No screen requires sign-in.
- `/account`: nickname (edit, same sanitising as rooms), avatar section (studio entry), match history (F4), sign out, **delete account and data**. `/privacy`: plain-language page in vi and en (what is stored: nickname, Google name/email/avatar URL as Better Auth keeps them, avatar image, matches; no selfie retained; how to delete). Copy is a draft for Keios, not legal advice.
- In-app browser guard: if the user agent looks like a webview (Zalo, Facebook/Messenger, Instagram, Line, generic iOS/Android `wv`), do not start OAuth. Show "Mở bằng Safari/Chrome để đăng nhập" with a copy-link button. Guests keep playing.
- Sessions last 90 days, refreshed daily, so "next visit" is signed in. The first sign-in creates the profile with nickname from the Google given name (sanitised) or "Khách".
- Existing guest data on the device (`lexcraft.rooms.nickname`) is offered once as the profile nickname if the profile is new.

### 4.2 Friendly / Friendly Bet (LEXC-12)

- Create-room form: **Chơi vui** (default, nothing recorded about a reward) or **Chơi vui có thỏa thuận** (Friendly Bet). Friendly Bet needs exactly 2 seats. The host picks a preset or types a description (1–80 characters, same sanitising as nicknames). Presets, equal prominence: *Người thua mời người thắng một ly bia*, *… một ly trà/nước*, *… một món ăn nhẹ*, *Tự nhập*. Always shown: "Thỏa thuận vui, tự nguyện. Có thể bỏ qua hoặc chọn đồ không cồn. Lexcraft không xử lý tiền hay đồ uống."
- Age: the first time a player creates or agrees to a Friendly Bet they tick "Tôi từ 18 tuổi trở lên" (soft affirmation; stored on the profile for signed-in users, in `localStorage` for guests; the `agree` message carries `ageAffirmed: true`, the server refuses without it).
- Lobby: the host's proposal is visible to every seat. A joiner must tap **Đồng ý** (or leave). The host can change the text before the game starts; any change clears all agreements. **Start** is refused by the server until every seat agreed (`challenge-not-agreed`). Once the game starts the agreement is frozen.
- Result: winner and loser come from the engine's `winners`. One winner: "{loser} mời {winner}: {description}". Tie: "Hòa. Không ai phải khao." Game ended by *End game* or expiry: "Ván không có người thắng. Thỏa thuận không áp dụng." The screen never asks whether the treat happened.
- Stored, always for finished rooms: one `match_record` per room (also for plain Friendly, with no reward text) and one `match_player` per seat. Nothing in `src/core/packs`, `src/core/game` or the scoring changes; the challenge is room administration, like seats and Q3.
- History (F4): signed-in users see their last 50 matches (date, venue/table, opponent nickname, result, agreement text).

### 4.3 Selfie avatar (LEXC-15)

- One fixed style, **`lexcraft-pub-v1`**: a flat, friendly, shoulders-up cartoon portrait with bold outlines and a warm pub palette on a plain coloured background. The prompt lives in code (`account/avatar/style.ts`) with a version; the user supplies only the selfie. No other style exists in Phase 1; a new look is a new version and old avatars keep theirs.
- Flow: consent sheet ("Ảnh selfie chỉ dùng để tạo avatar và không được lưu lại. Ảnh sẽ được gửi tới {provider} để xử lý. Tôi xác nhận đây là ảnh của tôi.") → camera capture or file pick (`<input type="file" accept="image/*" capture="user">`) → the browser crops to a square, downsizes to at most 768 px and re-encodes (this also drops EXIF) → upload → job → preview → **Dùng avatar này** / retry / delete.
- The selfie exists only in memory for the duration of one request. It is never written to disk or the database and never logged. Only the stylised output is stored (as a small WebP, or the V0 fallback), plus the consent version and time.
- Quotas (Q6): per signed-in user 5 generations/day, per guest device-IP bucket 10/day (hashed with a daily salt, raw IPs not stored), global `AVATAR_DAILY_CAP` (default 150/day, about US$6 at today's list price) as a hard cost ceiling. Over a limit the studio says so and offers stock avatars.
- Always-available fallbacks: initials-on-colour avatar, plus a set of stock avatars drawn in the same style (built by V1; shown when generation is unavailable or refused).
- Ownership: a signed-in user's avatar is `profile.avatar_id`. A guest gets `{ id, deleteKey }` kept in `localStorage`; after sign-in the guest avatar can be attached with that proof. Avatars are served at `GET /api/account/avatar/<id>.webp` (immutable cache). The id is an unguessable 128-bit capability, not a secret: anyone in the room can see it.
- In rooms: lobby seat chips, the score bar and game over show `players[].avatar` (V3). Missing avatar falls back to initials.

## 5. Work breakdown: serial vs parallel

```
 B0 LEXC-11 (done with this plan)
  |
  A0 contracts + decision record (serial)           V0 provider spike (docs only; may start with A0)
  |                                                   |
  A1 account service foundation (serial)              |
  |------------------+-----------------+--------------+
  A2 deploy         A3 client auth     V1 avatar service         (parallel, disjoint paths)
  |                  |                  |
  +--------+---------+                  V2 avatar studio client (after V1 and A3)
           |
          A4 rooms identity (serial in core/rooms + server + features/rooms)
           |
          F1 challenge model + protocol (serial, owns src/core/rooms)
           |
     +-----+------+
     F2           F3                                            (parallel)
  rooms server  rooms client
  + matches API  challenge UI
     |            |
     F4 history   V3 avatars in rooms/play (after F3 and V2)       (parallel)
     +-----+------+
           |
           Z  integration, live test, deploy, closeout (serial, last)
```

Why serial where it is: A0 freezes the contracts everyone imports. A1 builds the account composition root that A2, A3 and V1 plug into. A4 → F1 → F2/F3 all change `src/core/rooms` (`protocol.ts`, `types.ts`, `commands.ts`, `view.ts`), `server/` or `src/features/rooms`, so they run one after another. V-units live in `account/avatar/` and `src/features/avatar/` and run beside the rooms chain until V3 has to touch `features/rooms`, which waits for F3.

Spawn waves (at most 3 agents at once):

| Wave | Agents (in parallel) |
| --- | --- |
| 1 | A0 ‖ V0 |
| 2 | A1 |
| 3 | A2 ‖ A3 ‖ V1 |
| 4 | A4 ‖ V2 |
| 5 | F1 |
| 6 | F2 ‖ F3 |
| 7 | F4 ‖ V3 |
| 8 | Z |

### 5.1 Isolation protocol (applies to every unit)

- One git worktree and branch per unit: `plan/beer-house/<unit>` (see the `ce-worktree` skill). A conductor merges in wave order and runs `bun run typecheck && bun test` after each merge. No push (no remote is configured).
- A unit edits **only** the paths it owns (5.2). A needed change elsewhere goes to the conductor as a request.
- Frozen after A0: `src/core/account/**`. Frozen after F1: the rooms wire protocol and `RoomView` additions. Frozen after A1: the account route registry and the Better Auth config shape. Changes go through one conductor-scheduled fix at a time.
- `package.json` / `bun.lock`: A1 adds `better-auth` (exact pin). Any other dependency (for example V0's pure-JS image library) is added by the conductor in its own commit, pinned, and flagged to Keios. No other new dependencies are planned.
- `src/routeTree.gen.ts` is generated: no unit hand-edits it. Units commit route files; the conductor regenerates (`bun run build`) and commits the generated file after each merge that adds a route.
- Registries are pre-wired so parallel units do not touch the same file: A1 creates `account/routes/index.ts` importing stub modules `profile`, `ticket`, `matches`, `avatar`, `config`, `health` (stubs answer `501`) and `account/erase.ts` (a list of per-feature user erasers); A3 creates stubs `src/features/account/history/` and `src/features/avatar/` (public surface `Avatar`, `AvatarStudio`); A1 reserves migration numbers (3.4).
- Each unit does its own DOX pass for the folders it creates or owns. `account/AGENTS.md` is created by A1; later account units append their own bullet lines (not rewrite the file).
- Commits per unit use `feat(<area>): ... (LEXC-nn)`; docs-only commits use `docs:`. Redeploy after the merge group per the root `AGENTS.md` rule (section 8).

### 5.2 File ownership

| Path | Owner | Notes |
| --- | --- | --- |
| `src/core/account/**`, `src/core/__tests__/account-*.test.ts`, `src/core/index.ts` (export), `src/core/AGENTS.md` (account module) | A0 | Types, validators, ticket codec, match-record shape, avatar-id format, nickname/description sanitisers (reuse `sanitizeNickname`). Frozen after A0. |
| `DESIGN.md` (new sections "Accounts and profiles", "Friendly and Friendly Bet", "Selfie avatar"; amend Q7 nickname-only line and the Out-of-scope lines), `README.md` status line, root `AGENTS.md` (scope note, index: `account/`, this plan), `docs/plans/2026-10-27-demo-room-join.md` section 11 (one pointer line) | A0 | Docs only. |
| `docs/research/2026-10-28-avatar-provider.md` | V0 | Research note: provider choice, price, terms, output size, resize path. Dated briefs are committable (`.gitignore`). |
| `account/**` except `avatar/`, `matches/`, `migrations/010_*`, `migrations/020_*`; `account/AGENTS.md`; `account/.env.example`; `package.json` (`better-auth`, scripts `account:dev`, `account:build`), `bun.lock`, `tsconfig.json` (`include` gains `account`) | A1 | Config, composition root, Better Auth, db and migrations runner, profile / ticket / config / health routes, dev session route, erase registry, backup timer, logger, tests. |
| `deploy/account.Dockerfile` (+ `.dockerignore`), `deploy/account.compose.yaml`, `deploy/rooms.compose.yaml` (network + optional env_file), `deploy/caddy/lexcraft.caddy`, `scripts/komodo-deploy.sh`, `scripts/account-secrets.sh`, `scripts/account-backup.sh`, `docs/deploy.md`, `deploy/AGENTS.md`, `deploy.sh` (only if its printed plan changes) | A2 | Third stack, Caddy split, `lexcraft-net`, secret runbook. |
| `src/shared/auth/**`, `src/features/account/**` (except `history/`), `src/routes/account.tsx`, `src/routes/privacy.tsx`, `src/features/home/**` and `src/features/settings/**` (account chip only), `vite.config.ts` (proxy split), `src/shared/pwa` or `scripts/build-sw.ts` only if the denylist needs it, `src/features/avatar/index.ts` stub, `src/features/account/history/` stub | A3 | Sign-in, in-app browser guard, `/account`, `/privacy`, `Avatar` display with initials fallback. |
| `src/core/rooms/{protocol,types,commands,view,constants}.ts` (additive: `ticket`, `avatarId`, `players[].avatar`, error `ticket-invalid`), `server/{http,rooms-service,server,config}.ts`, `server/transport/ws.ts`, `server/account-client.ts` (ticket verify), `server/AGENTS.md`, `src/features/rooms/{api,room-client,use-room-connection,nickname-field,room-page,rooms-page,storage}.ts(x)` (identity only), `src/features/rooms/AGENTS.md` | A4 | Backwards compatible: v1 clients keep working. |
| `src/core/rooms/**` (challenge state, `agree`/`challenge` messages, `challenge` in `RoomView`, outcome, `match-record.ts` builder), `src/core/__tests__/rooms-*.test.ts` | F1 | Pure; no server or UI. |
| `server/**` (challenge handlers, `account-client.ts` poster with retry, `room-engine.ts` untouched), `account/matches/**`, `account/migrations/010_matches.sql`, `account/routes/matches.ts`, `account/erase.ts` (one registered eraser line) | F2 | Rooms server + match ingestion/query in the account service. |
| `src/features/rooms/**` (challenge UI: create form, lobby agree panel, result reminder; new `challenge/` folder), `src/features/play/turn-screens.tsx` (optional `reminder` slot prop only) | F3 | Presentational reuse by optional props. |
| `src/features/account/history/**` | F4 | History list on `/account`. |
| `account/avatar/**` (provider adapter, style, quotas, stock avatars, image pipeline), `account/migrations/020_avatar.sql`, `account/routes/avatar.ts`, `account/erase.ts` (one eraser line) | V1 | |
| `src/features/avatar/**`, `src/routes/avatar.tsx` | V2 | Takes over the A3 stub: consent, capture, crop/downsize, job polling, preview, delete, attach guest avatar after sign-in. |
| `src/features/rooms/{lobby,online-game,room-page}.tsx` (avatar chips), `src/features/play/shared-ui/**` (optional `ScoreBar` avatar prop) | V3 | After F3 merged. |
| `README.md` status line, `docs/plans/2026-10-28-beer-house-phase1.md` closeout, `docs/venue-qr.md` / pilot script, cross-unit tests, `./deploy.sh -y` run | Z | |

Conflict notes: `account/AGENTS.md` and `account/erase.ts` receive one-line additions from F2 and V1; the conductor resolves any textual conflict. `src/features/rooms/**` is touched by A4 (identity files), F3 (challenge files) and V3 (lobby, online-game); they never overlap in time because of the wave order.

## 6. Units, scope, acceptance criteria

Every unit: `bun run typecheck` and `bun test` pass, no new console errors, DOX pass done. Units that change a shipped artifact end with a redeploy by the conductor (section 8).

### A0 — Contracts and decision record (serial, first)

Scope: `src/core/account/`: `Profile`, `Ticket` (payload, `encodeTicket`/`decodeTicket`/`verifyTicket` over an injected `TicketSigner` port and clock), `MatchRecordInput` and validator, `ChallengeMode` / reward-description sanitiser, `AvatarId` (22-char base64url) and image mime allow-list, the account HTTP route table as types (`AccountApi`). DESIGN.md sections and the docs listed in 5.2.

Acceptance:

- Round-trip and tamper tests: a changed byte, wrong secret, expired ticket, wrong version, over-long payload all fail without throwing; a golden test pins one ticket and one `MatchRecordInput` JSON.
- The reward description sanitiser rejects control characters, trims, caps at 80 code points, and is shared by core rooms (F1) and the account validator.
- `DESIGN.md`, `README.md`, root `AGENTS.md` and `src/core/AGENTS.md` agree with this plan; the Lexcraft pack text still says no letter values, no bonuses; "Friendly Bet" is documented as room administration, not a rule. Docs-only part: no deploy.

### A1 — Account service foundation (serial)

Scope: `account/` service per 3.1–3.6: `config.ts` (`loadConfig(env)`), `server.ts` (`startAccountServer(config, deps)`, same injectable style as `server/`), Better Auth with `bun:sqlite` (WAL, foreign keys on), Google provider only when configured, `emailAndPassword` off, 90-day sessions, `trustedOrigins` = `ALLOWED_ORIGINS`, Cloudflare client IP header for Better Auth rate limiting, `user.deleteUser` enabled with the erase registry; migrations runner; routes `GET /api/account/healthz`, `GET /api/account/config`, `GET|PUT /api/account/profile`, `POST /api/account/ticket`, `DELETE /api/account/me`, dev session route, stubs for `matches` and `avatar`; `Origin` policy like `server/http.ts` (cross-origin POST refused); one-line JSON logs (never emails, tokens, nicknames); daily snapshot timer; `bun run account:dev` / `account:build`; `account/.env.example`.

Acceptance:

- Integration test on an ephemeral port with a temp SQLite file: dev session → `GET /profile` returns the seeded profile; `PUT /profile` sanitises and persists the nickname; `POST /ticket` returns a ticket that `verifyTicket` accepts with the shared secret and rejects after 60 s; unauthenticated profile/ticket calls are `401`; cross-origin POST refused; `DELETE /me` removes user, sessions, profile and runs the registered erasers.
- Sign-in availability: with no Google env, `/config` says `google:false` and `/api/auth/sign-in/social` is not offered; with fake Google env, the redirect URL Better Auth builds ends in `/api/auth/callback/google` on `BETTER_AUTH_URL` (assert without calling Google).
- Safety: the dev route is absent unless `LEXCRAFT_DEV=1`; the process refuses `LEXCRAFT_DEV=1` with a non-loopback `BETTER_AUTH_URL`; `/api/account/internal/*` without the bearer token is `401`, even from loopback.
- Restart test: write profile, restart the service on the same file, data is still there. Snapshot file appears and opens.
- `bun build account/main.ts --target=bun --outfile dist/account/main.js` produces a bundle that starts and answers `/api/account/healthz` and `/api/auth/ok`. If bundling Better Auth fails, A1 reports it and the fallback is a production `node_modules` copy in the image (still no `RUN` steps).
- Default test run needs no network and no Google credentials.

### A2 — Deploy plumbing (parallel after A1)

Scope: `deploy/account.Dockerfile` (pinned `oven/bun:1.4.4-alpine`, `COPY` only: bundle plus a `--chown` placeholder for `/data`), `deploy/account.compose.yaml` (stack `lexcraft-account`, `127.0.0.1:3022:3022`, named volume, non-root, `read_only` with `/data` and `/tmp` writable, `cap_drop: ALL`, `mem_limit: 256m`, `env_file: /etc/komodo/lexcraft-account.env`, networks `lexcraft-net`, healthcheck), `rooms.compose.yaml` joins `lexcraft-net` and reads `env_file` (`required: false`), Caddy split (specific `handle` blocks for `/api/auth/*` and `/api/account/*` to 3022, `/api/account/internal/*` → `404`, then `/api/*` to 3021, then the PWA), `komodo-deploy.sh` step order (network create if missing → **account stack** → rooms → web; account redeploy only when its hash tag changed, with `LEXCRAFT_ACCOUNT=auto|force|skip`; **skip with a warning when the host env file is missing**, so PWA deploys never break), `account-secrets.sh`, `account-backup.sh`, `docs/deploy.md` (new stack, secrets, backup, rollback, removal), port note for `ec2.md`.

Acceptance:

- `docker compose -f deploy/account.compose.yaml config -q`, `opfa-deploy komodo check` for it, `caddy validate`/`caddy fmt` pass; `./deploy.sh --dry-run` prints three stacks.
- First real deploy (conductor, outside venue hours): `https://lexcraft.openfarmgroup.com/api/account/healthz` → `ok`; `/api/auth/ok` answers; `/api/healthz` still `ok` (rooms); `/api/account/internal/matches` from the public internet → `404`; `/` unchanged.
- Redeploying only the account stack leaves a running room intact (rooms container id and uptime unchanged). Restarting the account container keeps the data (volume).
- `scripts/account-secrets.sh` run twice changes nothing the second time, and no secret value is printed or enters git/Komodo.

### A3 — Client sign-in, profile, privacy (parallel after A1)

Scope: `src/shared/auth/` (Better Auth client wrapper, `useSession`, `useAccountConfig`, `detectInAppBrowser`), `src/features/account/` (account chip, sign-in sheet, `/account` page with nickname edit and delete-account flow, `/privacy`), routes, Home/Settings chip, Vite proxy split, stubs described in 5.1.

Acceptance:

- Pure tests: in-app browser detection table (Zalo, FBAN/FBAV, Instagram, Line, Android `wv`, normal Chrome/Safari/iOS standalone → false), nickname field validation, session hook states (loading, guest, signed-in, service down → guest).
- With `account:dev`: dev sign-in shows nickname in the chip; reload keeps it; sign out returns to guest; delete account asks for confirmation, then returns to guest and the profile is gone. With the account service stopped: every page works as guest and shows "Tài khoản tạm thời không dùng được" only on `/account`.
- With `google:false` there is no Google button. In a simulated webview user agent the Google button is replaced by the open-in-browser hint with a copy-link button.
- 44 px targets, labelled controls, Phosphor icons only, vi and en copy, no Scrabble wording. `bun run build` passes; `sw.js` does not answer `/api/auth/*` or `/api/account/*` with the shell. `/play` and the editor are unchanged.

### A4 — Rooms identity (serial after A1 and A3)

Scope: core rooms `join.ticket?`, `join.avatarId?`, `players[].avatar`, error `ticket-invalid`; `RoomPlayer.userId` internal; rooms server verifies tickets (`ACCOUNT_TICKET_SECRET`, optional), still no outbound calls in this unit; rooms client fetches a ticket when signed in, retries once, falls back to guest; nickname prefilled from the profile; guest `avatarId` pass-through.

Acceptance:

- Core tests: parse/serialize golden for the new fields; `viewFor` never contains `userId`, ticket or token (extend the existing hidden-data search test); old v1 messages still parse.
- Server integration: valid ticket binds the seat and the view shows the ticket's avatar id; expired/forged ticket → `ticket-invalid`; no secret configured + ticket sent → treated as guest join (documented), not a crash; rejoin by seat token needs no ticket; guest join unchanged.
- Client tests with the fake transport: signed-in join sends a ticket; ticket failure retries once then joins as guest; nickname prefill does not overwrite a typed nickname.
- Live (local): two browser profiles, one dev-signed-in, one guest, complete a lobby join. Rooms still work with the account service stopped.

### F1 — Challenge model and protocol (serial after A4)

Scope (pure, `src/core/rooms`): `Room.challenge`, create-time challenge, host `challenge` message (lobby only, resets agreements), `agree` message (`ageAffirmed: true` required), `start` guard, outcome computed at finish (`decided` / `tie` / `no_winner` with winner and loser seats), `RoomView.challenge`, errors `challenge-invalid`, `challenge-not-agreed`, and `buildMatchRecord(room, reason)`.

Acceptance:

- Friendly Bet requires `maxPlayers === 2`; description 1–80 characters after sanitising; mode `friendly` carries no description.
- Start refused until every seat agreed; a description change clears agreements; agreement frozen after start; leaving the lobby drops that seat's agreement; the host cannot agree for someone else.
- Outcome table tested: one winner, tie, End game, expiry. Engine state and scoring untouched (existing rooms and pack tests pass unmodified).
- `viewFor` shows agreement state and the outcome to both seats and nothing hidden.
- `buildMatchRecord` output validates against the A0 validator and is idempotent per room.

### F2 — Rooms server challenge + match records (parallel with F3)

Scope: server handlers for `challenge`/`agree`, `POST /api/rooms` challenge body, `account-client.ts` poster (bearer token, in-memory retry 5 s / 30 s / 2 min, drop-and-log), `record on finish/ended/expired`; account side: `010_matches.sql`, `POST /api/account/internal/matches` (idempotent upsert), `GET /api/account/matches` (own history, paged, newest first), eraser that nulls `user_id` and replaces nicknames with "Đã xoá" for that user.

Acceptance:

- Integration (rooms + a real account service in one test, ephemeral ports): play a 2-seat Friendly Bet game with one ticketed seat and one guest; afterwards the signed-in user's `GET /matches` shows the opponent nickname, result and agreement text; the guest row exists with `user_id` null.
- Posting the same room twice stores one record. With the account service down, the game finishes normally for both players, and the record arrives after the service returns (inside the retry window) or `account-record-dropped` is logged after it.
- A wrong bearer token is `401`; the public path is `404` at Caddy (checked in Z). Deleting the account anonymises its rows.
- No raw tokens, emails or nicknames in logs. The rooms server still starts and works with none of the account env set.

### F3 — Rooms client Friendly Bet UI (parallel with F2)

Scope: create form (mode choice, presets, custom text, age affirmation, disabled with a reason unless seats = 2), lobby agree panel (proposal, per-seat agreed state, Đồng ý, host edit), result reminder in game over, copy per 4.2, vi and en labels.

Acceptance:

- Pure/helper tests: preset list and ordering, reminder text for decided/tie/no_winner in both languages, form validation, `agree` message mapping; a test fails if any string mentions money, "cược tiền", payment or "Scrabble".
- Against the fake room server: full flow create → join → agree → start → finish shows the right reminder on both phones; Start is disabled for the host until everyone agreed and says why.
- Live (two profiles, local): 390×844 and 1280×800; keyboard reachable; the voluntary/non-alcohol note is visible on the create form and the lobby.
- Plain Friendly (default) adds no extra step beyond one clearly labelled choice.

### F4 — History on `/account` (parallel after F2 and A3)

Scope: history list (last 50, "load more"), empty state, guest state ("Đăng nhập để giữ lịch sử"), result chips with text (not colour only).

Acceptance: renders from the real `GET /matches`; handles empty, error and offline; copy shows the agreement text and never a fulfilment status.

### V0 — Avatar provider spike (docs only, may start in wave 1)

Scope: `docs/research/2026-10-28-avatar-provider.md`. Compare Gemini image (`gemini-2.5-flash-image` or its current GA successor), OpenAI image edit, and AWS Bedrock image models on: identity-preserving stylisation from one photo, price per image today, data-retention and training terms on the paid API, safety filters (minors, nudity, disallowed content), latency, output size, regional availability from OpfaOS, whether credentials fit the host env-file pattern. Produce 5–10 sample outputs from consenting team photos with the draft style prompt (keep them out of git). Decide the **image pipeline**: the container has no native image library and no `RUN` steps, so choose between a pure-JS resize/encode dependency (pinned, bundleable), requesting a small output from the provider, or storing the provider JPEG with a size cap.

Acceptance: a recommendation with numbers (cost per avatar, p50/p95 latency, bytes per avatar), the final style prompt, the chosen pipeline, and a clear go/no-go on the default provider. If no provider passes the safety and retention bar, the feature ships with stock avatars only and V1 reduces to that.

### V1 — Avatar service (parallel after A1 and V0)

Scope: `account/avatar/`: provider adapter behind an `AvatarStylizer` interface (selected by `AVATAR_PROVIDER`, `off` supported), style constant `lexcraft-pub-v1`, `POST /api/account/avatar` (raw image body, `X-Selfie-Consent: v1` required, size and magic-byte checks, creates a pending row and an in-memory job), `GET /api/account/avatar/jobs/:id` (poll), `GET /api/account/avatar/:id.webp` (immutable cache), `DELETE /api/account/avatar/:id` (session owner or guest `deleteKey`), `PUT /api/account/profile/avatar` (attach, accepts a guest avatar with its `deleteKey`), quotas and the global daily cap (`avatar_usage`), stock avatars, sweep of stuck pending jobs after 2 minutes, eraser line, `020_avatar.sql`.

Acceptance:

- With a fake stylizer: a valid image yields a ready avatar of the allowed mime and size; a missing consent header, wrong mime, oversize body or bad magic bytes is refused; the selfie bytes appear in no table, file, log line or error message (test greps the temp data dir and the captured logs for a marker byte sequence).
- Quotas: the 6th generation for a user in a day and the cap+1 global generation are refused with a plain message and a stock-avatar hint; provider timeout/failure marks the job `failed` and does not consume quota.
- Ownership: a guest avatar can be deleted only with its `deleteKey`; `PUT profile/avatar` attaches a guest avatar and `GET /ticket` then carries it; deleting an account deletes its avatars.
- Contract check against the real provider runs only when `GEMINI_API_KEY` (or the V0 key) is present and costs at most a few images; it is excluded from the default test run.

### V2 — Avatar studio client (parallel after V1 and A3)

Scope: `/avatar` route and `src/features/avatar/`: consent sheet, capture/file pick, square crop and downsize/re-encode in the browser, upload, progress with polling and cancel, preview with retry/use/delete, stock avatar picker, guest `localStorage` record `{ id, deleteKey }`, attach after sign-in, entry points from `/account` and the rooms page.

Acceptance:

- Pure tests: crop/downsize math, EXIF-free re-encode (canvas path covered by a pure sizing helper), job polling state machine (pending → ready, failed, quota, timeout, offline), consent gating (no network call before consent).
- Live (local, fake stylizer): at 390×844 pick a photo, see progress, preview, use it; reload and the avatar is still there (guest via `localStorage`, signed-in via profile); offline shows a clear message; camera permission denied falls back to file pick.
- The consent text names the provider and says the selfie is not kept; there is no pre-ticked box. Avatars of all sizes keep their 1:1 shape and have an accessible name (the nickname).

### V3 — Avatars in rooms and play (parallel with F4, after F3 and V2)

Scope: avatar chips in lobby seats, score bar (optional prop on `ScoreBar`), game over; initials fallback; lazy `loading` and fixed dimensions so layout never jumps.

Acceptance: view tests with and without `avatar`; `/play` (local) renders unchanged because the prop is optional; a room with one avatar and one without renders both; no layout overflow at 390 px.

### Z — Integration, live test, deploy, closeout (serial, last)

Scope: cross-unit tests (full journey below), live UI test (section 7), `docs/deploy.md` check, a one-page venue script for the owner (where the QR sits, what staff say, what not to say: no "cược tiền", the treat is voluntary), README status, plan closeout with results, `./deploy.sh -y`.

Acceptance: section 7 passes with results recorded in this file; `bun run typecheck`, `bun test`, `bun run build` pass; production health URLs from A2 answer; the report lists what only a human can finish (Google client creds, real-phone venue run, legal review of the privacy copy).

## 7. Live UI test notes

Local rehearsal (every UI unit): `bun run account:dev`, `bun run rooms:dev`, `bun run dev`; two browser profiles (A signed in through the dev session, B guest) or one profile plus a phone on the LAN. Check 390×844 and 1280×800. Record URL, result and console/network errors. `vite preview` does not rewrite deep links, so use `bun run dev` for `/rooms/...` and `/account`.

Full journey (Z, local then production; production needs Google creds, otherwise use the guest and dev-session rows only locally):

1. **Guest QR path unchanged.** Open `/rooms?venue=beer-house&table=T07` on a clean profile with no account. Chip "Beer House · Table T07" shows; no sign-in prompt blocks anything; create a room, join from a second guest, play to the end.
2. **Sign in.** Account chip → Google → back on the same page, signed in, nickname seeded. Reload: still signed in. Close and reopen the browser the next day (or advance the session clock in test): still signed in.
3. **Persist.** Change nickname on `/account`; create a room: the nickname field is prefilled; reload `/account`: value kept (it came from the server, not `localStorage`: clear site data, sign in again, value is back).
4. **Friendly Bet.** Phone A (signed in): create a 2-seat room with Friendly Bet, preset "một ly bia", tick 18+. Phone B (guest): scan, join, sees the proposal, cannot be started until B taps Đồng ý; A edits the text → B's agreement clears; both agree; A starts; play to the end. Both phones show the same reminder naming loser and winner. Repeat with *End game* after 5 minutes disconnected: "không có người thắng". Repeat a tie if reachable (pass out an empty-ish board) or by unit test.
5. **History.** A's `/account` shows the match with opponent B's nickname, result and text. B (guest) sees the sign-in hint. Sign B in with a different Google account on another profile: the old guest match is not claimed (documented).
6. **Avatar.** On A: `/avatar` → consent → selfie → preview in the house style → use. Create a new room: the avatar appears in A's seat chip on both phones and in the score bar. B without an avatar shows initials. Delete the avatar: both fall back to initials in the next room.
7. **Failure drills.** Account service stopped: guest join, room play and local play all work; sign-in area says unavailable; a finished game logs `account-record-dropped` only after the retries. Rooms stopped: `/account` and `/avatar` still work. Quota exceeded: friendly message and stock avatars. Camera denied: file pick. Offline: `/play` pass-and-play still starts; account pages explain they need a connection.
8. **Webview and browser matrix (real phones, human).** Android Chrome, iOS Safari, iOS installed PWA, and the QR opened inside Zalo and Facebook/Messenger: Chrome/Safari sign in; installed PWA signs in and returns to the app (record whether it stays in the standalone window); the webviews show the open-in-browser hint and guests still play.
9. **Security spot checks.** `curl -i` public `/api/account/internal/matches` → `404`; `GET /api/account/profile` without a cookie → `401`; cross-origin POST with a foreign `Origin` → refused; a ticket older than 60 s is refused by rooms; no `uid` or token in any `view` frame (devtools); response headers on `/api/auth/*` carry `Secure; HttpOnly; SameSite=Lax` cookies.
10. **No regression.** `bun test`, `/play` all three modes, `/editor`, offline PWA after `bun run build && bun run preview`.

## 8. Order, deploy and operations

Recommended order (matches the request): **LEXC-11 commit (done with this plan) → LEXC-16 (A0, A1, then A2 ‖ A3) → A4 → LEXC-12 (F1, then F2 ‖ F3, then F4) → LEXC-15 (V0 early, V1 ‖ A2/A3, V2, V3 after F3) → Z.** V0 can run on day one because it only writes a research note; V1/V2 run beside the rooms chain; V3 waits for F3.

Deploy:

- Root `AGENTS.md` makes `./deploy.sh -y` mandatory after a shipped change is committed on main. The conductor runs it after each merge group that changes `src/`, `account/`, `server/`, `deploy/`, `public/` or build config. Docs-only units (A0 docs, V0) do not deploy.
- A2's first deploy is the only one that needs Keios (host env files, Google client). Until the secrets exist the account stack is skipped with a warning and the app deploys as before; sign-in stays hidden.
- A4 and F2 change `server/` and `src/core/`, which redeploys `lexcraft-rooms` and **ends live games**: deploy those outside venue hours (`docs/deploy.md` rule). The account stack alone never ends a game.
- Rollback: redeploy the previous tag; or remove the account `handle` blocks from `lexcraft.caddy` and reinstall (guest play and rooms keep working); rooms without the account env behave as today.
- Removal of the account stack later: stop the stack, keep the volume until Keios confirms deletion of stored data (it holds customer data), drop the Caddy blocks, release port 3022.

## 9. Open questions (defaults apply unless Keios answers)

| # | Question | Proposed default |
| --- | --- | --- |
| Q1 | Who creates the Google OAuth client and when? | Keios creates it (3.5). Until then sign-in is hidden and everything else ships. |
| Q2 | Database | SQLite in a Docker named volume (3.4). |
| Q3 | Guests get server identities (Better Auth anonymous plugin)? | No. Guests are ticketless; their matches are stored without a user link. Signing in does not claim old guest matches. |
| Q4 | Avatar provider | Gemini image model on the paid API, chosen in V0; fallback to stock avatars if it fails the safety/retention bar. |
| Q5 | Selfie retention | Never stored; memory for one request only. Provider-side retention follows its paid-API terms (V0 verifies). Consent text names the provider. |
| Q6 | Avatar quotas | 5/day per user, 10/day per guest bucket, 150/day global (about US$6/day worst case). |
| Q7 | Avatar style | One fixed style `lexcraft-pub-v1` (4.3). Keios may supply reference art; that creates `lexcraft-pub-v2`, not a second choice. |
| Q8 | Friendly Bet presets and order | Beer first, then tea/water, then snack, then custom, equal prominence, voluntary and non-alcohol note always shown (research Q5: confirm with the venue). |
| Q9 | Friendly Bet seats | Exactly 2. Rooms of 3–4 can only play Friendly. |
| Q10 | Track whether the treat happened | No. Lexcraft records the agreement only (research hard rule). |
| Q11 | Age gate | Soft "I am 18 or older" tick before creating or agreeing to a bet; no hard block; counsel to confirm with the venue. |
| Q12 | Retention of match records | Keep until the user deletes the account (then anonymised) or 24 months, whichever first; the 24-month purge is a follow-up job, not Phase 1. |
| Q13 | In-app browsers | Show the open-in-browser hint; do not attempt OAuth in a webview. |
| Q14 | Backups | Daily local snapshot (14 kept) plus an on-demand pull script; automated off-host copy later. |
| Q15 | Account deletion | Self-service; removes user, sessions, profile, avatars; match rows keep the record with user link removed and nickname replaced by "Đã xoá". |
| Q16 | Nickname source | Profile nickname prefills; the player can still type another per room. |
| Q17 | Privacy and consent copy | Draft by the implementer in vi and en, reviewed by Keios; not legal advice. |
| Q18 | Logo/brand on the Google consent screen | Name "Lexcraft", no logo until brand verification is worth the effort. |

## 10. Risks and mitigations

- **Google OAuth credentials and consent screen.** Not in Keios's hands yet, and testing-mode apps cap users and expire tokens. Mitigation: everything works without it (`google:false`), `account-secrets.sh` lists the missing keys, section 3.5 spells out the console steps, publish *In production* with basic scopes only.
- **Embedded webviews (Zalo, Facebook).** Google blocks sign-in there and many guests scan from those apps. Mitigation: detection plus open-in-browser hint (A3); guests are never blocked; matrix test on real phones (section 7, step 8). iOS installed-PWA redirect behaviour is unverified until that test.
- **AI provider cost, abuse and quality.** Cost: per-user and global daily caps, `AVATAR_PROVIDER=off` kill switch, no retries that bill twice. Abuse (nudity, minors, someone else's face): provider safety filters plus a fail-closed message, "this is me" consent, delete by owner, operator removal by SQL on `avatar`. Quality: V0 samples before building; stock avatars as fallback. The provider list price and model names change; V0 re-checks.
- **Selfie PII.** A face photo is sensitive personal data and leaves our server for a third party. Mitigation: memory-only handling, grep-based test that the bytes are never persisted or logged, explicit consent naming the provider, nothing stored but the stylised image, deletion path, privacy page. Vietnam's personal-data rules (Decree 13/2023/NĐ-CP and the personal-data law reported to apply from 2026) need counsel's review before a public launch; this plan is not legal advice.
- **Alcohol, minors, gambling optics.** Friendly Bet stays a recorded social agreement: no money, no fulfilment tracking, voluntary and non-alcohol copy, soft 18+ tick, two seats only, wording "thỏa thuận vui" rather than "cược". A test forbids money words in the UI strings.
- **New infrastructure drift** (third stack, shared Docker network, secrets on the host). Mitigation: A2 owns docs, idempotent network and secret scripts, dry-run output, removal checklist; rooms keeps working with the account env absent.
- **Image handling without native libraries** (container has no `RUN`, no `sharp`). Mitigation: V0 decides the pipeline up front; browser-side crop/downsize; pure-JS dependency flagged to Keios if needed.
- **Better Auth bundling or API drift.** Pin the exact version; A1 proves `bun build --target=bun` works and falls back to a copied production `node_modules`; schema validation on startup logs mismatches.
- **SQLite durability on one host.** Single writer, WAL, volume, daily snapshot, pull script; accepted for the pilot. Moving to Postgres is possible because only `account/` talks to the database.
- **Match record loss window** when the account service is down for more than the retry window. Logged and accepted; the on-screen reminder never depends on it.
- **Cookie and Cloudflare behaviour.** First-party same-origin cookies avoid CORS and ITP trouble; `/api/*` is not cached; avatars are cached by immutable id. Verified in Z step 9.
- **Merge conflicts in `features/rooms`, `server/` and `src/core/rooms`.** Mitigation: wave order (A4 → F1 → F2/F3 → V3), one writer per file at a time, additive protocol changes only.
- **Scope creep** into analytics, venue admin, leaderboards, anonymous accounts. Mitigation: section 1 non-goals; anything there needs its own plan.
- **Rule invention.** None: the Lexcraft pack is untouched; every undecided behavior is a numbered question with a default.

## 11. DOX note

This plan lives in `docs/plans/` (owned by the root `AGENTS.md`). This commit changes only the plan, the root `AGENTS.md` index line and the `.gitignore` research rule. A0 adds the `account/` child doc to the root index (the folder does not exist yet), updates `DESIGN.md`, `README.md` and `src/core/AGENTS.md`, and marks the "no accounts" scope lines as superseded for this plan. A1 creates `account/AGENTS.md`; A2 updates `deploy/AGENTS.md`; A4 and F2 update `server/AGENTS.md` (its "no outbound calls, no secrets" contract changes to "optional, only to the account service and only with the env set"); A3, A4, F3, V2 and V3 update the `AGENTS.md` of the feature folders they own; Z closes out this file.

## 12. Closeout (unit Z, 2026-10-28)

Local rehearsal on `main` (HEAD at start `8ce4f09`). Setup: `account/main.ts` with `LEXCRAFT_DEV=1`, `AVATAR_PROVIDER=fake`, test ticket and internal secrets, then `server/main.ts` with the same secrets and `ACCOUNT_INTERNAL_URL=http://127.0.0.1:3022`, then `vite dev` on `127.0.0.1:3000` (the proxy splits `/api` like Caddy). Headless Chromium driven through Playwright, one browser context per player, 390x844 unless noted. Sign-in used the dev session; Google was **not** involved. Screenshots and scripts were kept in `/tmp`, not in git.

### Gates

| Check | Command | Result |
| --- | --- | --- |
| Types | `bun run typecheck` | exit 0 |
| Tests | `bun test` (full suite, 76 files) | 1095 pass, 1 skip (the live Gemini contract test, needs `GEMINI_API_KEY`), 0 fail |
| Build | `bun run build` | exit 0 on 5 runs (cold, stdin inherited, piped to `tail`, and with the three dev servers up). The `exit 1` that F4 reported did **not** reproduce: the build ends with `[prerender] Prerendered 1 pages` and `[sw] precached 45 files`, and `scripts/build-sw.ts` ends with `process.exit(0)`. The likely cause was reading `$?` after a pipe (`bun run build \| tail`), which reports `tail`'s status; use `PIPESTATUS` or no pipe. No code change |
| Prod bundle has no dev sign-in | grep of `dist/client` for `dev/session` | 0 files (the dev copy strings stay in the bundle, the component and the fetch do not) |

### Journey results (section 7)

| # | Step | Result |
| --- | --- | --- |
| 1 | Guest QR path: `/rooms?venue=beer-house&table=T07` on a clean profile | Pass. Chip "Beer House · Table T07", no sign-in prompt blocking anything (the sign-in control only appears with Google configured), open-room list shows the other room, join by code, play to the end, game over on both phones. Console: only aborted requests of a navigation and one expected `401` on `GET /api/account/profile` for a guest |
| 2 | Sign in with Google, day-2 persistence | **Human-only** (needs the Google client). Local substitute: dev session cookie, 90-day `Max-Age`, `HttpOnly`, `SameSite=Lax`; `Secure` is absent over `http://127.0.0.1` and is expected in production because Better Auth derives it from the `https` `BETTER_AUTH_URL` (to confirm on the first real sign-in) |
| 3 | Nickname persistence | Pass. Saved "Anh Hai" on `/account`; a fresh context with the cookie but empty `localStorage` shows "Anh Hai" on `/account` and prefilled on `/rooms` |
| 4 | Friendly Bet: 2 seats, preset, 18+ | Pass. Host (signed in) picks "Friendly with an agreement" and a preset; the 18+ box is shown once (host's profile already had it, so it was hidden on later rooms), guest B's Đồng ý stays disabled until the box is ticked; Start stays disabled until B agrees and says why; host editing the text clears B's agreement ("Waiting to agree") and re-locks Start; re-agree unlocks it. Result reminders: decided game "Binh treats An: a tea or soft drink" and "An wins!" on both phones; tie "A tie. Nobody owes a treat."; **End game** after the guest was away: button absent at 0 min, present at 5 min 10 s, two taps, both sides "This room is closed ... No winner is recorded ... The agreement does not apply." |
| 5 | History | Pass against the real `GET /api/account/matches` (not fakes). The history page listed the win and the tie (checked on screen, newest first) with opponent nickname, a text result chip (Won / Tied), table, score and agreement text, never a fulfilment status; the raw JSON has no user id. The End game room was checked in the database only (`reason` `ended`, both results `none`, host row linked, guest row `user_id` null); its history row was not looked at on screen. The game finished while the account service was down is stored as a guest-only row (`user_id` null for both seats, because a signed-in cookie holder with the service down joins as a guest), so it is correctly absent from the user's history. Guest `/account` with Google configured shows "Sign in to keep your history"; with Google off the guest hint is hidden by design. Old guest matches are not claimed (not built, per scope) |
| 6 | Avatar (fake provider) | Pass. Consent sheet names Google (Gemini API), 55 days, 18+, 5 tries a day, nothing is sent before the box is ticked; file pick, crop, send, preview (about 3.5 s), "Use this"; persists after reload; shows in the host's score bar and lobby seat on **both** phones while the guest shows initials; no horizontal overflow at 390 px; stock avatar pick works; "Remove avatar" returns to initials and the next room shows initials. Quota: tries 1-5 accepted, 6th and 7th `429 quota-exceeded` with the stock hint, UI says so plainly; missing consent header `400`; bad magic bytes `415`. Camera denied/capture path **not run** (headless, file pick only). Real Gemini output **not run** (no key) |
| 7 | Failure drills | Pass. Account service stopped: `/account` says "Accounts are temporarily unavailable ... keep playing as a guest", a signed-in cookie holder and a guest still create, join and finish a room, `/play` starts; the rooms server logged `account.record.retry` at 5 s and 30 s and the record was **posted on the 3rd attempt** (stored guest-only, see step 5) after the service came back (about 35 s after the game); `account-record-dropped` was not exercised (needs the 2-minute window to lapse). Rooms server stopped: `/account` and `/avatar` work, `/rooms` still renders and says it could not load open rooms. Offline (production build + `vite preview`, service worker active): `/` and `/play` load and start, `/account` shows the unavailable card (it does not say "needs a connection"; acceptable), `/rooms` says online play needs a connection. The quota message was checked above |
| 8 | Real-phone / webview matrix (Android Chrome, iOS Safari, installed PWA, Zalo, Messenger) | **Human-only**, not run |
| 9 | Security spot checks | Pass locally: internal route without or with a wrong bearer `401`, right bearer with a bad body `400` (public path `404` is a Caddy rule, checked in the deploy step below); `GET /api/account/profile` without cookie `401`; foreign `Origin` on account writes `403`, on `POST /api/rooms` `403`; expired ticket handled by `rooms-server.test.ts`; in the WebSocket frames of a signed-in host, no ticket, no `uid`/`userId` key (the `joined` frame carries the player's own seat token next to the view, as before this plan). Cookie flags: see row 2 |
| 10 | No regression | `bun test` green; `/play` (Lexcraft) and offline PWA pass; `/editor` and the Crossword and Word Rack modes are covered by the existing pack and contract tests, not re-driven by hand |

Not covered: 1280x800 for the rooms screens (only `/account` was looked at), iOS/Android rendering, a real two-phone run, `account-record-dropped` after the retry window, `AVATAR_PROVIDER=gemini`.

### Findings

- None blocking. Cosmetic: in English the history agreement line reads "Binh treats You" (the viewer's own nickname is replaced by "You").
- The plan text above still names `gemini-2.5-flash-image` (sections 2 and V0). It was shut down on 2026-10-02; the shipped default is `gemini-nano-banana-2.1` (`account/config.ts`, V0 research). The plan is left as written.
- A first screenshot taken right after load can be blank until the page hydrates; wait for content in any test script.

### What only a human can finish

1. **Google OAuth client** (Keios): create the Web client, paste `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` into `/etc/komodo/lexcraft-account.env`, publish the consent screen, then verify sign-in, day-2 persistence and the `Secure` cookie flag (`docs/deploy.md`).
2. **Gemini key** (Keios) and the avatar quality/safety gates G1-G5 of `docs/research/2026-10-28-avatar-provider.md`; until then keep `AVATAR_PROVIDER=off` (stock avatars).
3. **Real-phone run** on the matrix of section 7 step 8 and the venue QR scan (`docs/venue-qr.md`), using `docs/venue-script.md`.
4. **Legal and venue review** of the privacy page and the Friendly Bet wording (drafts, not legal advice; Vietnam personal-data rules).
5. **Host steps**: `scripts/account-secrets.sh`, check port `3022` is free (`ss -ltn`), then the first `./deploy.sh -y` with the secrets present and `LEXCRAFT_ROOMS=force ./deploy.sh -y` once outside venue hours; add the port claims to `ec2.md`.

### Deploy (2026-10-28, `./deploy.sh -y` at `99963a9`)

- Release tag `lexcraft/v2026.10.28.1`. No live rooms at the time (`GET /api/rooms?venue=beer-house` returned `[]`, 17:06 local).
- `lexcraft-rooms` recreated (`r-63ad2a8758ed`, now with `ACCOUNT_INTERNAL_URL` and the `lexcraft-net` network); `lexcraft` (PWA) redeployed; Caddy site reinstalled.
- **Account stack skipped by design**: `/etc/komodo/lexcraft-account.env` does not exist on opfaos yet (human step 5 above). So `/api/account/*` and `/api/auth/*` answer `502`, sign-in stays hidden and every client falls back to guest.
- Production checks: `/healthz` `ok`, `/api/healthz` `ok`, `POST /api/account/internal/matches` `404` at Caddy, `/api/account/healthz` and `/api/auth/ok` `502` until the account stack exists. A production guest run (two contexts, `?venue=beer-house&table=T07`, create, join, start) worked with only the expected `502` on `/api/account/{profile,config}`.
