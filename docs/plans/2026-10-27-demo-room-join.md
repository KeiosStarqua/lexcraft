# Plan: temporary demo "Room": create / pick / join, two phones, one board

Status: done (R0–R6 built and deployed 2026-10-27). Live test run on emulated phones only; the real-phone remainder is listed in "R6 results" at the end of this file.
Date: 2026-10-27. Owner: Keios. Baseline: `main` at `bc6cdad` (k-init `fda852d`).

## 1. Decisions and goals

Settled by Keios:

- First customer is **Beer House**. The goal is **customer engagement**, not a game platform (see `docs/research/2026-10-27-beer-house.md`, section 1).
- Pilot day-1 is **1B: dual-phone, online create/join room**. Pass-and-play-only is not enough.
- Each table has a **QR code** that a guest scans to get into the game.
- For the demo, implement **selecting a Room to join**. This is **temporary**: a thin path to get two real phones into one real game on the live site.
- The existing multi-mode plan (`docs/plans/2026-10-27-multi-mode-rule-packs.md`, `bc6cdad`) stays as is. This plan is **additive**; it does not replace or reorder Units A–E (section 10).

Goals:

- Guest scans a table QR, types a nickname, sees open rooms for that venue, taps one (or creates one), and both phones play the same Lexcraft game with their own private racks.
- Works against the live `https://lexcraft.openfarmgroup.com` over mobile data and Wi-Fi, no account, no install.
- Same **Lexcraft rules** as today (`DESIGN.md`). Nothing about rules changes. Lexcraft is not Scrabble and no Scrabble branding is introduced.
- Easy to delete: one feature folder, one server folder, one deploy stack, one Caddy block (section 12.3).

Non-goals: section 11.

## 2. Baseline facts this plan relies on

Verified by reading the repo and `opfa-aws-manage/resources/ec2.md` on 2026-10-27:

- The app is a static, client-only PWA (TanStack Start SPA mode). Hosting is nginx in Komodo stack `lexcraft` on OpfaOS (`127.0.0.1:3020`), behind host Caddy (`/etc/caddy/sites/lexcraft.caddy`) and Cloudflare (proxied A record). `docs/deploy.md` already says: "If a backend is added later it is a separate stack, not part of this one."
- Core is plain TS and runs on Bun unchanged: `createGame(setup, { dictionary, cellTypes?, random? })`, `placeMove(state, placements)`, `exchangeTiles(state, letters)`, `passTurn(state)`; all return `{ ok, state | error }` and never throw on illegal moves. `GameState` holds `racks` (all players), `bag`, `letters`, `players`, `currentPlayerIndex`, `status`, `passStreak`, `winners`, `env`.
- Word lists are plain files in `public/dictionaries/{en,vi}.txt`, loaded through the `WordListSource` port (`loadGameDictionary`); core never reads files, so a server can supply an `fs` source.
- `features/play/session.ts` is a pure reducer that stages a turn (`toggle-tile`, `tap-cell`, `recall`, `shuffle`) and then calls `placeMove` / `exchangeTiles` / `passTurn` locally. `toPlacements(draft)` gives the `Placement[]`. `ScoreBar`, `RackPanel`, `GameOverPanel` take a `GameState` / `PlaySession`; `HandoffOverlay` is the one-device pass screen.
- `/play` setup is carried in URL search params; a custom board is a core share payload (`board=`, `decodePlayableBoardShare`).
- The Workbox service worker (`scripts/build-sw.ts`) sets `navigateFallback: '/_shell.html'` with no denylist. Any `/api/*` path would be answered with the app shell by the SW for navigations unless excluded (section 5.4).
- `.dockerignore` admits only `dist/client` and `deploy/nginx.conf`, so the existing image build context cannot build a second image.
- OpfaOS: t4g.large (8 GiB), ports in use per `ec2.md` include 3000, 3001, 3003, 3010, 3012, 3013, 3020, 4000, 8080, 8200, 9000. `3021` does not appear; R4 re-checks before claiming it. Caddy replaces `X-Forwarded-For` with the peer address, so with Cloudflare in front the real client IP is only in `CF-Connecting-IP`.
- `wrangler` is not installed on this machine and the `cf` CLI is documented in this repo only for `dns_records:edit`. Workers/Durable Objects tooling and credentials are **not verified**.
- `DESIGN.md` currently lists "Online multiplayer" and "Accounts and matchmaking" as out of scope for the demo (Locked). Keios's 2026-10-27 decision above supersedes that **for this temporary path only**; R0 records the exception in `DESIGN.md` (section 8).

Not verified (each is a named check in a work unit, not an assumption): `opfa-deploy` handling a second stack from one repo (R4), Cloudflare passing WebSockets for this zone and its idle timeout (R4, R6), the current pinned Bun base-image tag (R4).

## 3. UX

### 3.1 Entry points

| Entry | URL | Who |
| --- | --- | --- |
| Table QR | `/rooms?venue=beer-house&table=T07` | Guest at a table |
| Home button "Play online with a friend" | `/rooms` (venue defaults to `open`) | Anyone on the site |
| Invite link (host shares from lobby) | `/rooms/ABCD` | Friend, via chat or copied link |
| Manual code | type `ABCD` on the Rooms screen | Friend reading a code aloud |

`venue` and `table` are free-form labels (`venue`: `[a-z0-9-]{1,32}`, `table`: `[A-Za-z0-9-]{1,8}`). There is no venue registry in this plan; Beer House Phase 1's `/v/:slug` landing (research brief, section 6) will later redirect to `/rooms?venue=<slug>&table=<id>`, so QR codes printed now keep working.

### 3.2 Flow

```
QR scan / Home button
        |
        v
 [S1 Rooms]  nickname (prefilled from last visit) + open rooms of this venue + Create + "Have a code?"
     |  tap a room                    |  Create
     v                                v
 [S2 Lobby /rooms/ABCD]  code, invite link, seats, Start (host, needs >= 2 players)
        |  host taps Start
        v
 [S3 Play]  shared board, own rack only, "X's turn" banner, place / exchange / pass
        |  game ends
        v
 [S4 Over]  winners, scores, "Back to rooms"
```

- **S1 Rooms.** Header chip "Beer House · Table T07" when params exist. Nickname field first (1–16 characters, required, remembered in `localStorage`); no other sign-in. Below it, the list of **open rooms** (`status = lobby`, seats left) for the venue: host nickname, table label, seats `1/2`, language chips, a **Join** button. Rooms from the same table sort first. List refreshes by polling every 3 s and on focus. Empty state: "No open rooms. Create one and your friend can join it." **Create room** is the primary button. A "Have a code?" field accepts `ABCD` directly (works for any venue). Touch targets at least 44 px; Phosphor icons only; copy is plain, vi and en strings follow the app's existing language handling.
- **Create** has two choices only: language(s) (en, vi, as in New Game) and seats (2–4, default 2). Board is the default 15×15; the server also accepts a validated `board=` share payload so a link from the editor can create a custom-board room (no UI for it in v0).
- **S2 Lobby.** Large room code, **Copy invite link** (and the Web Share API when available), seat list with a connected dot, the host sees **Start game** (enabled with at least 2 seated players), guests see "Waiting for <host>". **Leave** returns to S1; if the host leaves a lobby, the room closes.
- **S3 Play.** Reuses the existing board, score bar, rack and staging. Differences from `/play`: no hand-off overlay (each phone holds one player), the rack shown is always the viewer's own, staging is enabled only on the viewer's turn, a "Waiting for <name>" banner otherwise, a "Reconnecting…" banner when the socket drops, and the opponent's connected dot in the score bar. Player order is seat order; the host is seat 0 and moves first (same as `createGame`).
- **S4 Over.** Existing game-over summary (winner(s) and scores, ties share the win). "Back to rooms" is the only exit; rematch is a new room (out of scope).
- A guest who closes the tab, reloads, or loses signal returns to `/rooms/ABCD` (or reopens the app) and is **auto-rejoined** to the same seat using the token stored in `localStorage`.
- Offline: Rooms needs a connection and says so ("Online play needs a connection") while local pass-and-play, New Game and the editor keep working offline as today.

## 4. Room model

Pure TypeScript in `src/core/rooms/`; no sockets, no React, no Phaser. The server and tests drive it; the client only imports types and the view shape.

```ts
type RoomStatus = 'lobby' | 'playing' | 'finished' | 'closed'

interface RoomPlayer {
  seat: number            // 0..maxPlayers-1; equals the engine player index
  nickname: string        // 1..16 chars, trimmed, NFC, no control chars; made unique within the room
  token: string           // secret, server-side only; proves ownership of the seat on rejoin
  connected: boolean
  joinedAt: number        // epoch ms
}

interface RoomConfig {
  maxPlayers: number      // 2..4, default 2
  languages: string[]     // 'en' | 'vi' (the supported demo languages)
  boardPayload?: string   // core share payload; absent = default 15x15
}

interface Room {
  id: string              // random uuid, server-side
  code: string            // 4 chars from ABCDEFGHJKMNPQRSTUVWXYZ23456789 (no I, L, O, 0, 1), unique among live rooms
  venue: string           // 'open' when no venue param
  table: string | null    // label from the QR, display only
  host: number            // seat of the host (always 0 in v0)
  players: RoomPlayer[]
  status: RoomStatus
  pack: 'lexcraft'        // the only pack today; string so the multi-mode PackId can replace it
  config: RoomConfig
  game: GameState | null  // engine state, server-side only (holds every rack and the bag)
  version: number         // +1 on every change; carried in every snapshot
  createdAt: number
  updatedAt: number
}
```

- The room's mode is the `pack` field. It is `'lexcraft'` now. When Unit A of the multi-mode plan lands, `pack` becomes `PackId`, the Create form gains a mode choice from the registry, and the one adapter file in section 7 switches from `placeMove` to `RulePack.applyMove`. Nothing else in the room model changes.
- **Lifecycle:** `lobby` → `playing` (host Start, at least 2 players, calls `createGame`) → `finished` (engine `status`) ; `closed` when the host leaves a lobby, the host ends the room, or it expires.
- **Expiry (in memory, swept every minute):** lobby idle 30 min; playing with nobody connected for 2 h; finished or closed after 10 min. Hard cap 200 live rooms; creating beyond it returns `server-busy`.
- **Seat rules:** a join with a valid `token` reattaches that seat (the previous socket is closed); a join without one takes the next free seat only in `lobby`; `playing` rooms accept only returning tokens. A full lobby rejects with `room-full`.
- **Not stored anywhere durable.** Restarting the rooms server ends all rooms (accepted for a temporary demo; section 12.2 tells the operator when to avoid redeploying it).

### 4.1 Privacy: what each phone may see

The server is authoritative and never sends the whole `GameState`. `viewFor(room, seat)` builds the snapshot:

```ts
interface RoomView {                   // JSON, one per seat
  v: 1
  code: string; venue: string; table: string | null
  status: RoomStatus; version: number
  mySeat: number; host: number
  config: RoomConfig
  players: { seat: number; nickname: string; connected: boolean; score: number | null }[]
  game: null | {                       // only while playing / finished
    letters: (string | null)[]         // board letters, row-major
    currentPlayerIndex: number
    passStreak: number
    bagCount: number                   // a number, not the letters
    rackCounts: number[]               // sizes only
    winners: number[]
    lastMove: string | null            // "Ann played CAT for 6."
  }
  myRack: string[]                     // only the viewer's own rack; [] in the lobby
}
```

Opponent racks and bag contents never leave the server, so a curious guest cannot read them in devtools. The board layout comes from `config` (default or `boardPayload`), so it is not repeated in every snapshot.

### 4.2 Wire protocol v1

One WebSocket per player, JSON text frames. Validation is hand-written in `src/core/rooms/protocol.ts` (core has no zod); malformed frames get `error` and are dropped, never thrown.

Client → server:

| Message | Fields | Rule |
| --- | --- | --- |
| `join` | `nickname`, `token?` | First frame after connect. With a valid token: reattach. Otherwise: take a seat (lobby only). Server replies `joined`. |
| `start` | – | Host only, lobby only, at least 2 players. |
| `place` | `placements: {x,y,letter}[]`, `base: number` | Current seat only. `base` is the `version` the client saw; mismatch returns `stale` and a fresh snapshot. |
| `exchange` | `letters: string[]`, `base` | As above. |
| `pass` | `base` | As above. |
| `leave` | – | In lobby: free the seat (host leaving closes the room). In play: see Q3. |
| `ping` | – | Heartbeat every 25 s. |

Server → client:

| Message | Fields |
| --- | --- |
| `joined` | `token` (given once; client stores it), `view` |
| `view` | full `RoomView`, sent to **every** seat after **every** change (boards are at most 25×25, so a full snapshot is a few KB and removes diff bugs) |
| `error` | `code` (`room-not-found`, `room-full`, `not-host`, `not-your-turn`, `bad-state`, `stale`, `invalid-message`, `server-busy`, or the engine `ActionError` code), `message` (plain language, shown in the existing `StatusLine`) |
| `pong` | – |

HTTP (same origin, JSON):

- `GET /api/rooms?venue=<slug>` → `[{ code, host: nickname, table, seats: n, maxPlayers, languages, createdAt }]`, **lobby rooms with a free seat only**, newest first, at most 20. A venue is required, so there is no global browse of every room.
- `POST /api/rooms` `{ venue, table?, config }` → `{ code }`. The creator then connects the WebSocket and sends `join` (seat 0 becomes host).
- `GET /api/healthz` → `ok`.
- WebSocket: `GET /api/rooms/<code>/ws` (upgrade). The `Origin` header must equal the configured site origin (plus `http://localhost:3000` when `LEXCRAFT_DEV=1`), or the upgrade is refused.

Abuse limits (best-effort, temporary): nickname sanitised and length-capped; frames over 8 KB closed; at most 20 messages per 10 s per socket; at most 30 room creations per 10 min (5 originally; raised in LEXC-14 for venue Wi-Fi) per `CF-Connecting-IP` (header is spoofable if the origin is hit directly, accepted here); 200-room cap.

## 5. Sync approach for the temporary demo

### 5.1 Options considered

| Option | For | Against |
| --- | --- | --- |
| **A. Small Bun server (WebSocket) as a second Komodo stack on OpfaOS** | Reuses the engine unchanged (`src/core` is plain TS and Bun runs it), so the server **is authoritative** and can keep racks private. Same hosting, same `opfa-deploy` flow, same Caddy pattern as the existing `xuong-xom-xao-api` Bun service. Zero new vendors or credentials. A same-origin path (`/api/*`) avoids CORS and keeps the QR on one hostname. One process, in-memory rooms: simplest thing that works for a pilot. | Single instance, rooms lost on restart, one more container to run. Acceptable for a temporary demo. |
| B. Cloudflare Worker + Durable Object | Edge-hosted, hibernating sockets, state survives restarts. | Tooling is not set up (`wrangler` absent, `cf` scoped to DNS only), a second deploy pipeline outside `opfa-deploy`, a Worker route on a proxied zone to configure, and the DO would need the core engine bundled to stay authoritative. More moving parts than the pilot needs. |
| C. Pure relay (clients run the engine, server forwards moves) | Server is trivial. | Racks and the bag must live on a client or be shared, so devtools reveals the opponent's rack; two engines can diverge; no authority. Rejected for a game with hidden racks. |
| D. Third-party realtime (Firebase, Ably, Supabase, PartyKit) | Quick to start. | New vendor, account, secret and cost; Keios prefers existing OpfaOS infrastructure. Not chosen. |

### 5.2 Pick: A

**A Bun WebSocket server on OpfaOS, authoritative, in-memory, second stack `lexcraft-rooms`, port `127.0.0.1:3021`.** Justification:

- It is the smallest design that keeps racks secret and rules identical to the single-device game, because it runs the same `placeMove` / `exchangeTiles` / `passTurn` with the same dictionary files.
- Hosting and deploy are already solved on this box; nothing is bought, no secret exists (`docs/deploy.md`: "No secrets exist for this stack"), and the existing static stack is untouched, so a PWA redeploy never kills a live game.
- It needs no new runtime dependency: `Bun.serve` has native WebSockets.
- The price is non-durability and one instance. For a pilot of a few concurrent tables that is fine, and section 4 documents it. If the pilot succeeds, Option B or a durable store is the production follow-up (not in this plan).

Fallback if Cloudflare does not pass WebSockets well on this zone (R4 and R6 check this early): switch the transport to HTTP POST for moves plus Server-Sent Events for snapshots behind the same `/api/rooms` paths. The room core, snapshots and server logic do not change, only the transport adapter does. This fallback is designed in (transport isolated in `server/transport/`) but not built unless needed.

### 5.3 Connection behavior

- Heartbeat `ping` every 25 s keeps the Cloudflare idle timeout (documented at 100 s; to be confirmed in R4) from closing quiet sockets.
- The client reconnects with backoff (1 s, 2 s, 4 s, up to 10 s) and re-sends `join` with its token; the server answers with a fresh `view`, so there is no replay logic.
- The server marks a seat `connected: false` on close and broadcasts it; the opponent sees a dot change and a "<name> is reconnecting" hint. There is no turn timer in v0 (Q3).
- Moves are applied one at a time per room (single-threaded event loop; the `base` version guards double taps and stale clients).

### 5.4 PWA interaction

- `scripts/build-sw.ts` gets `navigateFallbackDenylist: [/^\/api\//]` and no runtime caching of `/api/*`; WebSocket upgrades are not intercepted by a service worker anyway. Without the denylist a navigation-style fetch to `/api/...` would receive the app shell.
- `/rooms` and `/rooms/:code` are SPA routes, so the app shell loads them from cache; only the data needs the network.
- Dev: `vite.config.ts` proxies `/api` (with `ws: true`) to `127.0.0.1:3021`, so `bun run dev` plus `bun run rooms:dev` gives the same single-origin shape as production.

## 6. QR

- **Table QR** encodes `https://lexcraft.openfarmgroup.com/rooms?venue=<venueSlug>&table=<tableId>`, e.g. `.../rooms?venue=beer-house&table=T07`. One QR per table; the same QR works every night. It lands on S1 with the venue chip and table label already set, which is what makes "pick a room at my table" work without codes.
- **Room code / invite link** `/rooms/ABCD` is the secondary path (friend not at the table, or the table QR was not used). The lobby shows the code in large type and offers copy/share. An in-app QR image of the invite link is **not** built (would need a runtime QR dependency); showing the code and a copy button is enough for a table of two.
- **Making the printable QR images:** `scripts/table-qr.ts <venue> <table...>` writes `qr/<venue>-<table>.svg` and prints the URLs. It needs one QR encoder; proposed as a single pinned **devDependency** (not shipped to the client). This is a new dependency, so it needs Keios's approval before R5 adds it (Q5). Fallback with no dependency: the script prints the URLs only and Keios generates the QR images with any generator.
- QR and table params are labels, not authentication. Anyone with the URL can see the open rooms of that venue; that is acceptable for a table game (no personal data, nickname only).
- S1 shows "No personal data needed. Only a nickname." (Q7).

## 7. Architecture and layering

Clean Architecture per root `AGENTS.md`: dependencies point inward.

```
server/                      Bun process: HTTP + WebSocket shell, timers, rate limits (framework layer)
  main.ts                    entrypoint, reads env (PORT, HOST, ALLOWED_ORIGINS, LEXCRAFT_DEV)
  transport/ws.ts            socket <-> protocol messages (the only file that knows WebSocket)
  rooms-service.ts           in-memory store, expiry sweep, code generation, per-room serialization
  room-engine.ts             THE adapter to the rules engine (placeMove / exchangeTiles / passTurn / createGame)
  dictionaries.ts            fs-backed WordListSource, cached per language
src/core/rooms/              pure room model, commands, viewFor, protocol parse/serialize (inner layer)
src/features/rooms/          client feature: pages, hooks, socket client, viewer adapter (public surface in index.ts)
src/routes/rooms.tsx, rooms.$code.tsx   thin routes
```

- `room-engine.ts` is the **single seam** to the game rules. A later swap to the rule-pack registry (multi-mode Unit A) changes only this file.
- The client never contains room rules. It stages a turn with the existing reducer cases, sends the commit as a message, and renders the next `view`.
- **Viewer adapter (client):** a pure `toViewerSession(view)` builds the `PlaySession`-shaped data that `ScoreBar`, `RackPanel`, `GameOverPanel` and the board already consume (the viewer's rack in the viewer's slot, empty arrays for the others, `bagCount` as a placeholder-length list, the board from `config`). Staging cases of `sessionReducer` are reused unchanged; the `play`, `exchange` and `pass` cases are **not** dispatched online, they become `place` / `exchange` / `pass` messages built from `toPlacements(draft)` and the selected rack letters. Local pre-validation is optional; the server's `error` is the authority and is shown in the existing `StatusLine`.
- The few presentational components that read a whole `GameState` (`ScoreBar`, `GameOverPanel`) may get a **behavior-preserving props narrowing** by R3 (they take the fields they use). `/play` must render identically (existing `session.test.ts` and a screenshot comparison, section 9.4).

## 8. Work units

Isolation protocol is the same as the multi-mode plan section 7.1: one git worktree and branch per unit (`plan/rooms/<unit>`, see the `ce-worktree` skill), a conductor merges and runs `bun run typecheck && bun test` after each merge, units edit only the paths they own, no push (no remote is configured), `src/routeTree.gen.ts` is generated and only R3 may regenerate it, and every unit does its own DOX pass for the folders it creates.

```
 R0 (docs) --> R1 (core rooms)
                 |
        +--------+---------+---------+
        R2       R3        R4        R5      (parallel after R1; disjoint paths)
      server   client    deploy      QR
        +--------+---------+---------+
                 |
                R6 (integration, live two-phone test, deploy)
```

### 8.1 File ownership

| Path | Owner | Notes |
| --- | --- | --- |
| `DESIGN.md` (new section "Temporary demo rooms"), `README.md` status line, root `AGENTS.md` (index + scope note), `src/core/AGENTS.md` (rooms module), `docs/plans/` index line | R0 | Docs only. Whichever of this plan and multi-mode Unit A lands first adds the `docs/plans/` index line; the other leaves it. |
| `src/core/rooms/**`, `src/core/__tests__/rooms-*.test.ts`, `src/core/index.ts` (export) | R1 | Pure model, commands, `viewFor`, protocol. |
| `server/**`, `server/AGENTS.md`, `tsconfig.json` (`include` gains `server`), root `package.json` scripts `rooms:dev`, `rooms:build` | R2 | No new dependencies. `package.json` is edited only for the two scripts. |
| `src/features/rooms/**`, `src/routes/rooms.tsx`, `src/routes/rooms.$code.tsx`, `src/routeTree.gen.ts`, `src/features/home/**` (one button), narrow edits to `src/features/play/{hud,turn-screens,rack-panel}.tsx` (props only), `scripts/build-sw.ts` (denylist), `vite.config.ts` (dev proxy) | R3 | Features may import `shared/` and `core/`. |
| `deploy/rooms.compose.yaml`, `deploy/rooms.Dockerfile` (+ its `.dockerignore`), `deploy/caddy/lexcraft.caddy`, `scripts/komodo-deploy.sh`, `docs/deploy.md`, `deploy/AGENTS.md` | R4 | Second stack, Caddy path split, port claim note. `deploy.sh` keeps its canonical call. |
| `scripts/table-qr.ts`, `docs/venue-qr.md` (how to print), `package.json` devDependency (if approved) | R5 | Only after Keios approves the dependency (Q5). |
| Cross-checks, `docs/plans/2026-10-27-demo-room-join.md` status notes, `./deploy.sh -y` run, closeout | R6 | |

Frozen once R1 merges (changes go through the conductor, one at a time): `src/core/rooms/protocol.ts` and the `RoomView` shape. R2 and R3 are built against it.

### R0 — Decision record and DOX (serial, first, docs only)

Scope: `DESIGN.md` gets a "Temporary demo rooms" section stating that online rooms are allowed for the Beer House pilot by Keios's decision of 2026-10-27, are temporary, use the unchanged Lexcraft rules, and leave all other Locked decisions as is; the "Out of scope" lines for online multiplayer/matchmaking are annotated "except the temporary demo rooms". `README.md` status line, root `AGENTS.md` scope note ("online rooms are a temporary demo path; AI/variants still later") and Child DOX Index entries for `server/` and `src/core/rooms/`.

Acceptance: no code changed; the documents agree with each other and with this plan; no deploy (docs-only).

### R1 — Pure room core (serial after R0)

Scope: `src/core/rooms/` with `types.ts` (section 4), `commands.ts` (`createRoom`, `joinRoom`, `leaveRoom`, `startRoom`, `submitMove`, `setConnected`, `expireRooms`), `view.ts` (`viewFor`), `protocol.ts` (message types, `parseClientMessage`, `serialize`), `code.ts` (room code and token helpers with injected `Random`), tests. Commands are immutable and return `{ ok, room | error }`; time and randomness are injected. Moves go through a port `RoomEngine` (`start`, `place`, `exchange`, `pass`) so core stays testable with a stub; the real adapter is R2's `room-engine.ts`.

Acceptance (all with `bun test`):

- Create/join/leave/start transitions, seat assignment, unique nicknames, token rejoin, `room-full`, `not-host`, `not-your-turn`, `stale`, `bad-state`.
- `viewFor`: a deep-equal test proving no other seat's rack letters, no bag letters and no tokens appear anywhere in a seat's view (serialize and search the JSON for each hidden letter sequence).
- Protocol: malformed, oversize and unknown messages are rejected without throwing; a golden test pins the JSON for each message type.
- Expiry sweep per section 4; room cap behavior.
- `bun run typecheck` and `bun test` pass; the existing core tests are untouched.

### R2 — Rooms server (after R1; parallel with R3, R4, R5)

Scope: `server/` per section 7. HTTP routes and WebSocket handler from section 4.2, `Origin` check, limits, heartbeat, expiry timer, fs-backed dictionary loader (language lists read from a configurable `DICTIONARY_DIR`, default `public/dictionaries`), `room-engine.ts` adapter around `createGame` / `placeMove` / `exchangeTiles` / `passTurn`, structured one-line logs (room created, started, finished, closed; never nicknames' tokens). A list that cannot be loaded refuses room creation with `server-busy` instead of falling back to the permissive stub, so both phones always validate the same words. `rooms:dev` runs it with `LEXCRAFT_DEV=1` on `127.0.0.1:3021`.

Acceptance:

- An integration test starts the server on an ephemeral port with a stub dictionary and a seeded `Random`, connects two real WebSocket clients, and plays a scripted game: create, list, join, start, legal place, illegal word rejected with the engine message, wrong-turn rejected, exchange, pass until the game ends, winners correct. The score after each move equals the single-device engine result for the same seed and moves.
- Reconnect test: drop one socket mid-game, reconnect with the token, receive an identical `view`; a second connection with a bad token is refused.
- Origin test: a foreign `Origin` upgrade is refused; the configured origin is accepted.
- Limits tests: oversize frame, message rate, 200-room cap, create rate.
- No outbound network calls; process starts with only `PORT`, `HOST`, `ALLOWED_ORIGINS`, `DICTIONARY_DIR`; `GET /api/healthz` returns `ok`.
- `bun run typecheck` and `bun test` pass.

### R3 — Client: Rooms, Lobby, Play (after R1; parallel with R2, R4, R5)

Scope: `features/rooms` with the Rooms screen (nickname, room list polled with TanStack Query, create, code entry), Lobby, Play (viewer adapter and the reused board/rack/score components), Over; a `useRoomConnection` hook (connect, heartbeat, backoff reconnect, token and nickname in `localStorage` under `lexcraft.rooms.*`); routes `/rooms` (search params `venue`, `table`) and `/rooms/$code`; a Home button using a Phosphor icon; service-worker denylist; Vite dev proxy. For development before R2 merges, the hook accepts an injected transport so the UI can run against an in-memory fake room built on R1.

Acceptance:

- Pure helper tests: `toViewerSession` (own rack in the viewer's slot, nothing else leaks), commit-action mapping (`toPlacements` to `place`), reconnect backoff schedule, nickname sanitising, route search-schema (valid and invalid `venue`/`table`).
- `/play` regression: the existing `session.test.ts` passes unmodified and the single-device `/play` looks and behaves as before (section 9.4).
- UI meets the root rules: 44 px targets, keyboard reachable, labelled controls, Phosphor icons only, error text plain language; no Scrabble wording anywhere.
- `bun run typecheck`, `bun test`, `bun run build` pass; `bun run build` output still precaches the shell and `dictionaries/*.txt`, and `sw.js` contains the `/api/` denylist.

### R4 — Deploy plumbing (after R1; parallel; needs R2's entrypoint to build the image, can start with a stub)

Scope:

- `deploy/rooms.Dockerfile`: pinned Bun image (tag verified at implementation time), `COPY` of the bundle produced by `bun build server/main.ts --target=bun` and of `public/dictionaries`; no `RUN` steps so the linux/arm64 build needs no emulation (same reasoning as `deploy/Dockerfile`). A `rooms.Dockerfile.dockerignore` keeps the context to the bundle and word lists, since the shared `.dockerignore` only admits `dist/client`.
- `deploy/rooms.compose.yaml`: stack `lexcraft-rooms`, image `lexcraft-rooms:<tag>`, `pull_policy: never`, `127.0.0.1:3021:3021` only, `read_only`, non-root, `mem_limit: 128m`, healthcheck on `/api/healthz`, env `ALLOWED_ORIGINS=https://lexcraft.openfarmgroup.com`. No secrets.
- `deploy/caddy/lexcraft.caddy`:

  ```
  lexcraft.openfarmgroup.com {
  	encode gzip
  	handle /api/* {
  		reverse_proxy 127.0.0.1:3021
  	}
  	handle {
  		reverse_proxy 127.0.0.1:3020
  	}
  }
  ```

- `scripts/komodo-deploy.sh` builds and ships both images and deploys both stacks (rooms first, so the `/api` route never points at nothing), then runs the existing DNS and Caddy steps. `./deploy.sh -y` stays the single canonical call.
- Before editing: read `opfa-aws-manage/tools/opfa-deploy/AGENTS.md` and the `kon` pattern to confirm `opfa-deploy` supports a second stack from one repo; if not, add a second `opfa-deploy komodo deploy` invocation in `komodo-deploy.sh` (as the existing script does for one stack) rather than reimplementing anything. Re-check `ec2.md` that `3021` is still free, then record the claim for Keios to add to `ec2.md` (that file lives in another repo; this plan does not edit it).
- Confirm Cloudflare passes WebSockets for `lexcraft.openfarmgroup.com` and note the observed idle timeout.
- `docs/deploy.md` and `deploy/AGENTS.md` updated: two stacks, ports, the `/api/*` split, and the operator rule "do not redeploy `lexcraft-rooms` while a table is mid-game; PWA-only redeploys do not touch it".

Acceptance:

- `./deploy.sh --dry-run` prints a plan covering both stacks.
- `docker build` of both images succeeds for linux/arm64 locally; the rooms image runs `GET /api/healthz` → `ok` with the word lists present.
- After `./deploy.sh -y` (R6): `https://lexcraft.openfarmgroup.com/healthz` → `ok` (static), `https://lexcraft.openfarmgroup.com/api/healthz` → `ok` (rooms), `/` and `/play` still return the app, and a `wss://lexcraft.openfarmgroup.com/api/rooms/<code>/ws` upgrade succeeds from outside the box.
- Port `3021` is not reachable from the internet (same `nc` check as `ec2.md` records for `3020`).

### R5 — Table QR kit (parallel; blocked on Q5 only for the dependency)

Scope: `scripts/table-qr.ts`, `docs/venue-qr.md` (naming, print size, "QR at the table says: scan to play with a friend", no-money wording per the research brief). Output SVGs are not committed.

Acceptance: running it for `beer-house T01 T02` prints the two exact URLs of section 6 and writes two SVGs that decode (verified with any QR reader) to those URLs; invalid venue/table labels are rejected with a clear message.

### R6 — Integration, live two-phone test, deploy (serial, last)

Scope: merge in order R0, R1, then R2–R5; run the full checks; `./deploy.sh -y`; execute section 9 on real phones; fix findings in small follow-ups; closeout with a DOX pass.

Acceptance:

- `bun run typecheck`, `bun test`, `bun run build` pass on merged `main`.
- `./deploy.sh -y` succeeds, or the failure and reason are reported (a laptop NXDOMAIN cache can fail the final health poll although the site is up; `docs/deploy.md` has the check).
- Every item of section 9 is recorded with device, network, time and pass/fail.
- Q1–Q6 are answered in `DESIGN.md` or marked still open with a note to Keios.

## 9. Live two-phone test

Run against production after the R6 deploy. Use two real phones (for example one Android on mobile data and one iPhone on venue Wi-Fi, so the test also proves the public path and different networks). Record URL, device, network, result, and console/network errors (remote debugging via `chrome://inspect` or Safari Web Inspector, or screenshots of any error banner).

### 9.1 Preflight (laptop)

1. `curl -s https://lexcraft.openfarmgroup.com/healthz` → `ok`; `curl -s https://lexcraft.openfarmgroup.com/api/healthz` → `ok`.
2. `curl -s 'https://lexcraft.openfarmgroup.com/api/rooms?venue=beer-house'` → `[]`.
3. Open a WebSocket to `wss://lexcraft.openfarmgroup.com/api/rooms/ZZZZ/ws` with a foreign `Origin` → refused; with the site origin and an unknown code → `room-not-found`.

### 9.2 Happy path

1. Print or display the table QR for `beer-house` / `T07`. Phone A scans it with the stock camera app. Expect the browser to open `/rooms?venue=beer-house&table=T07` and show the "Beer House · Table T07" chip and an empty room list.
2. Phone A enters nickname "An" and taps **Create room** (2 seats, default language). Expect the Lobby with a 4-character code and A listed as host, connected.
3. Phone B scans the same QR. Expect the Rooms screen to list A's room (host "An", table T07, seats 1/2). Enter nickname "Bình", tap **Join**.
4. Both phones show the Lobby with two connected seats. Only A sees **Start game**; B sees "Waiting for An". The room disappears from the list for a third observer (laptop `curl`, seats full).
5. A taps **Start**. Both phones show the same board, empty; each shows seven letters in its own rack; the score bar shows both names; "An's turn" is highlighted on both.
6. B's phone: staging is disabled and shows "Waiting for An". Confirm B's rack letters are visible only on B's phone (compare the two screens).
7. A places a valid word that covers the start cell and taps **Play**. Expect, on both phones within about 1 s: the word on the board, A's score updated, the turn passing to B, and the last-move text.
8. B plays a valid crossing word. Expect the same, with B's score.
9. A tries an invalid word. Expect the engine's plain-language message on A only and no change on B.
10. A taps **Exchange**, B taps **Pass**, then both pass in a row (or play on) until the game ends. Expect both phones to show the same winner(s) and scores, and a way back to Rooms.
11. Compare final scores against a hand calculation of one scored word using the formula in `DESIGN.md`.

### 9.3 Failure drills

- **Reload:** B reloads the tab mid-game. Expect B back in the same seat with the same rack and the current board, no new join.
- **Offline blip:** A turns on airplane mode for about 10 s, then off. Expect "Reconnecting…" on A, a "reconnecting" hint for A on B, and a full recovery with no lost move. Repeat with a 40 s outage.
- **Lock screen:** lock A's phone for 60 s on A's turn, unlock. Expect recovery via reconnect.
- **Close and reopen:** B closes the tab, reopens `/rooms` later in the same browser. Expect to be offered or auto-sent back to the live room.
- **Wrong turn / double tap:** B double-taps Play quickly on B's turn (one move accepted); B tries to act on A's turn (no staging).
- **Full / stale code:** a third phone opens the invite link of a full room → "Room is full"; opens a finished room's code → "Room not found" or "Game over".
- **Different table:** a phone at `table=T08` sees A's room listed (same venue), with the T07 label; same-table rooms sort first.
- **Language:** create a vi room; play a toneless syllable; confirm the same acceptance on both phones.
- **PWA:** install on one phone, update the app (reload twice), confirm `/rooms` still loads and `/api/healthz` is **not** answered with HTML; with the phone offline, `/play` pass-and-play still starts and `/rooms` shows the "needs a connection" message.
- **No regression:** single-device `/play` and the editor behave as before.

### 9.4 Local rehearsal before deploy (R3/R2 developers)

`bun run rooms:dev` and `bun run dev`; open `http://localhost:3000/rooms` in two browser profiles (or one phone on the LAN via `dev --host`), repeat 9.2 at 390×844 and 1280×800, and compare `/play` screenshots before and after R3 for the single-device regression.

## 10. Relation to the multi-mode plan (Units A–E)

- **Independent in intent.** This plan adds an online path around the existing Lexcraft rules. It does not touch the `RulePack` interface, the shared schema, Crossword, or the Scrabble-like pack, and it does not reorder or replace Units A–E. Those units stay as written in `docs/plans/2026-10-27-multi-mode-rule-packs.md`, including its section 9, which still lists online multiplayer as out of scope **for that plan**. This plan is the explicit, temporary exception requested by Keios for the pilot.
- **Single seam.** All rules calls from the server go through `server/room-engine.ts`. When Unit A lands, only that file moves to `RulePack.applyMove` and `Room.pack` becomes `PackId`.
- **Public API stays stable.** The server imports only `@/core`'s public surface that Unit A keeps via its `core/game` shim, so Unit A's golden-comparison test also protects the server.
- **File overlap to manage.** Unit A moves `features/play` into `features/play/packs/lexcraft/`; R3 makes small props-only edits to `hud.tsx`, `turn-screens.tsx` and `rack-panel.tsx`. Both also add `docs/plans/` to the DOX index and edit `DESIGN.md`. Therefore **R3 and Unit A must not run concurrently**. Recommended order (Q1): **rooms first** (small, pilot-critical, temporary), then Unit A rebases onto it; if Unit A merges first, R3 edits the moved files at their new paths. R0, R1, R2, R4, R5 do not overlap with Unit A and can run any time.
- **Later convergence.** If the room feature survives the pilot, it becomes a "play online" option on top of the rule-pack registry (a Create-form mode choice). That is a follow-up plan, not part of this one.

## 11. Out of scope

- Payments, wagers, money handling, drink or reward fulfilment; the Friendly Bet / reward step from the research brief.
- House Challenge, venue discounts or promotions.
- Full Beer House admin, venue registry, venue landing `/v/:slug`, analytics/metrics dashboards (a single `console` line on create/start/finish in the server is the only telemetry).
- Accounts, login, profiles, friends lists, global matchmaking, public global room browse (listing is per venue only). (Optional Google accounts, Friendly / Friendly Bet and selfie avatars are now covered by `docs/plans/2026-10-28-beer-house-phase1.md`; money, payments and fulfilment tracking stay out of scope.)
- AI opponents, spectators, chat, emojis, rematch flow, leaderboards, saved/resumable games across a server restart.
- Multi-mode rule packs and Units A–E (link only, section 10); Crossword or Scrabble-like online play.
- A durable store, multi-instance scale-out, Cloudflare Workers / Durable Objects (named as the production follow-up in section 5.2).
- An in-app QR image generator, push notifications, turn timers (Q3), custom-board UI in Create (server accepts the payload; no screen for it).
- Native apps; languages beyond en and vi.

## 12. Deploy, operations, removal

### 12.1 Redeploy rule

Per root `AGENTS.md`, after each meaningful change that ships in the PWA is committed on main, redeploy with `./deploy.sh -y`. R2 through R5 all change shipped artifacts (server image, SPA, Caddy, SW), so R6 redeploys once the merged result is verified, and any later fix to `src/`, `public/`, `server/`, `deploy/` or build config is followed by `./deploy.sh -y`. Skip only when Keios says skip, or the change is docs-only (this plan, R0). Report the deploy result (or why it was skipped) in each closeout. Details: `docs/deploy.md`.

### 12.2 Operating notes for the pilot

- Redeploying the static PWA does not affect live games. Redeploying `lexcraft-rooms` ends them; do it outside venue hours.
- Check `docker logs lexcraft-rooms` on OpfaOS for room create/start/finish lines. No personal data is logged beyond nicknames in room-creation lines (decide in R2; default: do not log nicknames).
- Rollback: redeploy the previous tag, or remove the `handle /api/*` block from `lexcraft.caddy` and reinstall it; the static app and local play keep working.

### 12.3 Removal checklist (this is temporary)

Delete `server/`, `src/core/rooms/`, `src/features/rooms/`, `src/routes/rooms*.tsx` (regenerate `routeTree.gen.ts`), the Home button, `deploy/rooms.*`, the `/api` split in `lexcraft.caddy`, the `lexcraft-rooms` stack and image on OpfaOS, `scripts/table-qr.ts`, the SW denylist and Vite proxy entries, the `DESIGN.md` exception section, and the `server/` and `rooms` DOX index lines. Release port `3021`.

## 13. Open questions (defaults apply unless Keios says otherwise)

| # | Question | Proposed default |
| --- | --- | --- |
| Q1 | Build order against multi-mode Unit A | Rooms first; Unit A rebases (section 10). |
| Q2 | Default languages and board for a Beer House room | App default language, 15×15. Beer House sessions may want vi-first and a smaller board; decide before the pilot. |
| Q3 | Abandoned game (a player leaves or stays disconnected for a long time) | No turn timer; after 5 minutes disconnected the other player may **End game**, which closes the room without recording a winner. This is room administration, not a Lexcraft rule, but it needs Keios's yes. |
| Q4 | Seats | Default 2, host can choose up to 4 (`DESIGN.md` allows 1–4 players; online minimum is 2). |
| Q5 | New devDependency for printable QR images | Allowed as one pinned devDependency, otherwise print URLs and generate QR elsewhere. |
| Q6 | Is `lexcraft-rooms` / port `3021` acceptable as the stack name and port? | Yes, subject to the `ec2.md` re-check in R4. |
| Q7 | Show the venue and table chip and the "no personal data, only a nickname" line to guests | Yes. |

## 14. Risks and mitigations

- **Cloudflare/WebSocket surprises on a mobile network.** Mitigation: heartbeat, token reconnect with full-snapshot resync, R4 and R6 test early on real mobile data; SSE+POST fallback pre-designed behind the same transport seam.
- **Rooms lost on restart.** Accepted for a temporary demo; separate stack so PWA deploys do not cause it; operator rule in 12.2.
- **Cheating through devtools.** Mitigated by server authority and `viewFor`; a test proves hidden data is absent from snapshots. Nicknames and table labels are unauthenticated by design.
- **Merge conflicts with Unit A.** Mitigated by ordering (section 10) and a single rules seam.
- **Scope creep toward Beer House Phase 1** (rewards, admin, metrics). Mitigated by section 11; anything there needs its own plan.
- **Rule invention.** No rule changes; every undecided room-administration behavior is a numbered question with a default.
- **New infrastructure drift** (second stack, Caddy split). Mitigated by docs updates in R4, the single canonical `./deploy.sh -y`, and the removal checklist.

## 15. DOX note

This file lives under `docs/plans/`. This commit changes only this file; the root `AGENTS.md` Child DOX Index gains the `docs/plans/` line, plus `server/` and `src/core/rooms/` lines, when R0 and the units that create those folders land. R6 marks this plan done or deletes stale parts at closeout and removes the plan together with the feature if the feature is removed.

## R6 results (2026-10-27, Asia/Saigon)

Deploy: `./deploy.sh -y` at 21:41 (both stacks, `lexcraft-rooms:r-095586c08a62`, PWA `lexcraft-web`), then again at 21:56 after a service-worker fix (`e9a3ea8`; rooms image unchanged, so live games stayed up). Checked from outside: `/healthz` and `/api/healthz` → `ok`; `/` and `/play` → 200 `text/html`; `/api/rooms?venue=beer-house` → `[]`; `3020` and `3021` time out from the internet (not public).

Test rig: two isolated Chromium contexts (separate profiles, touch + mobile emulation, 390×844, DPR 2) driven by Playwright from one Linux laptop on one home network, against `https://lexcraft.openfarmgroup.com`. **Not real phones:** no iOS/Android, no mobile-data vs Wi-Fi split, no real lock screen, no install-to-home-screen, no real camera QR scan (the QR is the same URL, opened directly). Those rows are marked "emulated" or "not run" below and remain for Keios.

| § | Item | Result | Note |
| --- | --- | --- | --- |
| 9.1.1 | `/healthz`, `/api/healthz` → `ok` | pass | 21:41, curl |
| 9.1.2 | `/api/rooms?venue=beer-house` → `[]` | pass | 21:41, curl |
| 9.1.3 | wss with foreign Origin refused; site Origin + unknown code → `room-not-found` | pass | 21:42, Bun client: foreign Origin → HTTP 403 (close 1002); site Origin → 101, `error room-not-found`, close 4003. Cloudflare passes the WebSocket upgrade. |
| 9.2.1–9.2.8, 9.2.10 | Happy path: chip and empty list, create, list and join, lobby and Start only for host, start, private racks, valid word, crossing word, exchange, passes to game over | pass | 21:48 (room `4YBJ`), also 21:47 and 21:46; the update reached the other phone in about 0.12–0.15 s |
| 9.2.9 | Invalid word | pass | "Not in the dictionary: ALIBITV" on the player's phone only, the other phone unchanged |
| 9.2.11 | Hand calculation | pass | First word scores its length (start cell has no multiplier); crossing word scored 6 for a 6-letter word; both phones show the same totals and the same winner |
| 9.3 Reload | Reload mid-game | pass | same seat, rack and board, no new join (22:08) |
| 9.3 Offline blip 10 s, 40 s | Real TCP drop through a local proxy (the CDP "offline" switch does not close an open WebSocket, so it was not used) | pass | "Reconnecting…" on the dropped phone, "<name> is reconnecting…" on the other; recovered about 6 s after the network returned (backoff); the next move arrived; no lost move (22:05–22:06) |
| 9.3 Lock screen 60 s | CDP page freeze | emulated | page resumed and stayed seated; the server did not mark it away, so this is not a real lock-screen test |
| 9.3 Close and reopen | New tab on `/rooms` | pass | "Your game is waiting / Rejoin room" offered and worked (22:08) |
| 9.3 Wrong turn / double tap | Two clicks on Play; acting on the other's turn | pass | one move accepted; letters, Play and Pass disabled off-turn |
| 9.3 Full / stale code | Third phone on a started room, unknown code, finished room | pass | "This game has already started"; "Room ZZZZ was not found"; finished code → "not found" |
| 9.3 Different table | `table=T08` | pass | sees the T07 room (same venue) labelled T07; a different venue does not list it. Same-table-first sorting has unit tests only |
| 9.3 Language vi | vi room | pass | toneless syllables `COT`, `ĐOEN` accepted identically on both phones |
| 9.3 PWA | SW control, `/api/healthz` not HTML, offline `/rooms` and `/play` | pass (emulated) | after the fix below; "update the app" from an older installed version not run |
| 9.3 No regression | `/play`, `/editor` | pass | load and render |

Findings:

- **Fixed** (`e9a3ea8`): the service worker was never registered in production, because it waited for a `load` event that had already fired when the root route's effect ran. Offline mode and the PWA install path depended on it.
- **Observed, by design:** more than the limit of room creations in 10 minutes from one address returns 429 and the screen says "Too many rooms created from this device. Try again in a few minutes." At a venue behind one NAT, create bursts could hit this; the limit was raised from 5 to 30 in LEXC-14 for that reason.
- **Open for Keios:** the OpfaOS port claim for `3021` in `opfa-aws-manage/resources/ec2.md` (see `docs/deploy.md`, "Port claim note"). Real two-phone run (Android on mobile data and iPhone on venue Wi-Fi), QR scan with the stock camera, real lock screen, airplane mode and PWA install/update.

