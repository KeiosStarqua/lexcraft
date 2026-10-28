# server

## Purpose

Temporary demo rooms server for the Beer House pilot (plan R2: `docs/plans/2026-10-27-demo-room-join.md`; locked in `DESIGN.md` "Temporary demo rooms"). A Bun process with HTTP and WebSocket that keeps rooms in memory and is authoritative: it runs the unchanged Lexcraft rules from `src/core` and sends each seat only its own view. Removable as a unit (plan section 12.3).

## Ownership

- `main.ts` — entrypoint: env → config, warms the en/vi word lists, starts the server, handles SIGTERM/SIGINT
- `config.ts` — `loadConfig(env)`; reads only `PORT` (3021), `HOST` (`0.0.0.0`; `127.0.0.1` in dev), `ALLOWED_ORIGINS` (default `https://lexcraft.openfarmgroup.com`), `DICTIONARY_DIR` (default `public/dictionaries`), `LEXCRAFT_DEV=1`, the optional `ACCOUNT_TICKET_SECRET` (at least 32 characters, the same value as the account service; unset = tickets are not verified, nothing else changes; the value is never logged), and the optional pair `ACCOUNT_INTERNAL_URL` (http(s) base URL; a malformed value is a `ConfigError`) + `ACCOUNT_INTERNAL_TOKEN` (never logged): match records are posted only when both are set
- `server.ts` — composition root `startRoomsServer(config, deps)` (`Bun.serve`, sweep timer); tests inject dictionaries, seeded randoms, clock, logger, limits
- `http.ts` — `/api/healthz`, `GET /api/rooms?venue=`, `POST /api/rooms`, the `Origin` policy
- `transport/ws.ts` — the only file that knows the Bun WebSocket API (upgrade handshake, Origin check, 8 KB payload cap, idle timeout)
- `rooms-service.ts` — in-memory store, per-seat session fan-out, message and create rate limits, join timeout, expiry sweep, the `challenge` / `agree` message handlers and the optional challenge in the create body, and `recordEnded` (hands a room that really played to the `MatchRecorder` once, on finish, End game or expiry, via `buildMatchRecord`); transport-neutral (`Connection` = `send`/`close`)
- `room-engine.ts` — THE adapter to the rules (`createGame` / `placeMove` / `exchangeTiles` / `passTurn`); the only server file that calls them
- `dictionaries.ts` — fs-backed `WordListSource` and the per-language `DictionaryStore`
- `account-client.ts` — `createAccountClient({ url, token })`: the `MatchRecorder` that posts a `MatchRecordInput` (canonical JSON, bearer token) to `<url>/api/account/internal/matches`; never awaited by a game; retries in memory after 5 s, 30 s, 2 min on a network error, timeout, `5xx`, `408`, `429`, drops other refusals at once, and logs `account-record-dropped` (plan unit F2)
- `ticket-verifier.ts` — `createTicketVerifier(secret, now)`: local HMAC-SHA256 check of a room ticket through the core `verifyTicket` / `TicketSigner` port (plan unit A4); `{ ok: false }` carries no detail
- `random.ts` — CSPRNG-backed `Random` (`crypto.getRandomValues`)
- `logger.ts` — one-line JSON logs
- `__tests__/` — `rooms-server.test.ts` (integration: real server, real WebSockets, including the ticket and avatar cases), `server-units.test.ts`, and `rooms-records.test.ts` (challenge/agree, records on finish/ended/expired with a fake recorder, the poster against a fake fetch, and rooms + a real account service in one test; it imports the account test helpers)

## Local Contracts

- Wire protocol and view shape come from `src/core/rooms` (`protocol.ts`, `viewFor`), which is frozen; the server never builds a snapshot itself and never sends `GameState`, racks, the bag, or tokens. Room rules (seats, turns, `stale`, expiry, Q3 End game) live in `src/core/rooms/commands.ts`; this folder adds no rules.
- Imports go through `@/core`. Core never imports `server/`.
- Production randomness (room codes, ids, seat tokens, bag shuffles) is the CSPRNG; `Math.random` must not reach a token. Seeded `Random` is for tests only.
- A word list that cannot be loaded refuses room creation (`server-busy`); there is no fallback to the permissive stub, so both phones validate the same words.
- `Origin` for a WebSocket upgrade must be in `ALLOWED_ORIGINS` (a missing one is refused); dev mode also accepts `http://localhost:3000` and `http://<host>:3000`. A cross-origin POST is refused; a POST without `Origin` (curl) is allowed.
- Limits: frames over 8 KB closed; 20 messages per 10 s per socket (then closed); 30 room creations per 10 min per `CF-Connecting-IP` (raised from 5 for venue Wi-Fi behind one shared public IP, LEXC-14; spoofable if the origin is hit directly, accepted); 200 live rooms; a socket must `join` within 10 s.
- Close codes: 1000 normal/left, 1008 rate limit, 4001 replaced by a newer socket of the same seat, 4002 join timeout, 4003 join refused.
- Logs are one JSON line per event (room created/started/finished/closed/removed, `account.record.posted` / `.retry`, `account-record-dropped`). Never log nicknames, tokens, user ids or the agreement text.
- Identity (Beer House Phase 1, unit A4): a `join` may carry a `ticket` (signed-in) and/or an `avatarId` (guest pass-through). A ticket is verified only for a new seat, locally with `ACCOUNT_TICKET_SECRET`; a join with a valid seat `token` ignores any ticket. Valid: the seat stores the ticket's `userId` (server-side only, never in a view, listing or log) and the ticket's avatar id. Expired, forged or malformed: error `ticket-invalid`, the socket stays open and no seat is taken, so the client resends `join` without the ticket (guest). No secret configured: a ticket is ignored and the join is a guest join (logged as `rooms.ticket.ignored`, never a crash). A join waiting for its ticket check refuses a second `join` (`bad-state`), and a socket dropped meanwhile seats nobody.
- Challenge (plan unit F2, rules in `src/core/rooms/challenge.ts`): `POST /api/rooms` takes an optional `challenge` object (a non-object is `400`; a bad proposal is `400 challenge-invalid`); the `challenge` and `agree` messages go through the same `apply` path as every other command. Friendly Bet is room administration: this folder adds no game rule and never touches `room-engine.ts`.
- Match records: a started room that finishes (`completed`), is ended (Q3, `ended`) or is swept while playing (`expired`) is handed to the recorder exactly once (`recorded` set, pruned when the room is removed); a lobby that never started and a host leaving record nothing. A recorder that throws is logged and ignored. Without the pair of account variables there is no recorder and nothing is sent; the account service being down never delays or fails a game, and the retry state is lost on restart (accepted loss window, plan 3.3).
- The only outbound call is the match-record POST to `ACCOUNT_INTERNAL_URL` (ticket checks are local; the account service only has to be up when a ticket is issued or a record is delivered), no files written. The secrets are the optional `ACCOUNT_TICKET_SECRET` and `ACCOUNT_INTERNAL_TOKEN`. State is lost on restart (accepted; plan 12.2).
- No dependencies beyond Bun and `src/core`. Do not add any.
- Port `3021` is claimed for this stack; deploy files live in `deploy/` (R4).

## Work Guidance

- Keep the transport (`transport/ws.ts`) separate from the service so an SSE + POST fallback replaces only that file.
- When the multi-mode rule packs land, change only `room-engine.ts`.

## Verification

- `bun test server` (integration test starts the server on an ephemeral port), plus `bun run typecheck` and `bun test`.
- `bun run rooms:build` bundles `dist/rooms/main.js`; `bun run rooms:dev` runs with `LEXCRAFT_DEV=1` on `127.0.0.1:3021`.

## Child DOX Index

No child docs.
