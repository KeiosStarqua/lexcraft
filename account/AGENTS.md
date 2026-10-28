# account

## Purpose

The account service (Beer House Phase 1, plan unit A1: `docs/plans/2026-10-28-beer-house-phase1.md` 3.1-3.6; `DESIGN.md` "Accounts and profiles"). A Bun process with Better Auth and SQLite (`bun:sqlite`) that owns sign-in, profiles and avatars and, in a later unit, match records. Separate from `server/` so redeploying it never ends a game and removing rooms never touches accounts. Optional by design: rooms and local play work without it, and guests are never blocked.

## Ownership

- `main.ts` — entrypoint: env -> config, starts the server, handles SIGTERM/SIGINT
- `config.ts` — `loadConfig(env)` (`ServiceConfig`), the dev guard `assertDevSafe`, `googleEnabled`; variables are listed in `.env.example`
- `server.ts` — composition root `startAccountServer(config, deps)` (async: Better Auth tables, own migrations, `Bun.serve`, snapshot timer); tests inject clock, logger, extra erasers and migrations
- `auth.ts` — THE Better Auth wiring behind the `AuthFacade` (Google only when configured, no e-mail/password, 90-day sessions, `trustedOrigins`, Cloudflare IP header for rate limiting, `user.deleteUser` with the erase registry, dev-session plugin only in dev). Routes never import Better Auth
- `http.ts` — JSON helpers, `AccountErrorBody` responses, the `Origin` policy (a copy of `server/http.ts` rules), bounded JSON body reader
- `routes/` — the route registry: `index.ts` (`buildRoutes`, `createRouter`), `types.ts` (`Route`, `RouteContext`, `requireUser`), and one module per area: `health`, `config`, `profile`, `ticket`, `me`, `avatar` (V1, backed by `avatar/`), `dev` (registered only when `config.dev`), and `matches` (F2, backed by `matches/`)
- `db.ts` — `openDatabase` (WAL, foreign keys on), the numbered-migration runner, `VACUUM INTO` snapshots (14 kept); `migrations/` holds `NNN_name.sql` files imported as text and listed in `migrations/index.ts`
- `profile-store.ts` — all SQL of the `profile` table; `erase.ts` — the per-feature user eraser registry; `crypto.ts` — HMAC `TicketSigner` adapter and constant-time bearer compare; `logger.ts` — one-line JSON logs
- `avatar/` — the selfie avatar service (V1); see `avatar/AGENTS.md`
- `matches/` — match records (F2): `store.ts` (`createMatchStore`: idempotent `record`, paged `history`, `anonymise`; all SQL of `match_record` / `match_player`), `eraser.ts` (`matchesEraser`), `index.ts`. No own AGENTS.md; this file covers it
- `.env.example`, `sql.d.ts` (typing for `.sql` text imports), `__tests__/` (`account-server` integration, `account-config`, `account-units`, `account-bundle`, shared `helpers.ts`)

## Local Contracts

- Contracts come from `src/core/account` (frozen after A0): `Profile`, ticket codec, `AccountApi` types, match-record shape. Import them through `@/core`; this folder imports nothing from `server/` or `src/features`, and core never imports `account/`.
- Route table is `AccountApi`: `GET /api/account/healthz|config|profile|matches`, `PUT /api/account/profile`, `POST /api/account/ticket`, `DELETE /api/account/me`, `POST /api/account/internal/matches`, the avatar routes (`avatar/AGENTS.md`), and `POST /api/account/dev/session` (dev only). Better Auth owns `/api/auth/*`. Frozen after A1: the route registry and the Better Auth config shape; later units fill stubs and append, they do not reshape.
- Request order in `server.ts`: `/api/auth/*` -> Better Auth; `/api/account/internal/*` needs `Authorization: Bearer ACCOUNT_INTERNAL_TOKEN` BEFORE routing (no token configured = always `401`; Caddy also answers `404` there); other writes need an allowed `Origin` (missing is allowed: curl, the rooms server); then the route table.
- `LEXCRAFT_DEV=1` registers the dev session route and is refused unless `BETTER_AUTH_URL` and `HOST` are loopback (checked in `loadConfig` and again in `startAccountServer`). It is never set in production.
- Missing optional env degrades, never crashes: no Google pair -> `/config` says `google:false`; no `ACCOUNT_TICKET_SECRET` -> `POST /ticket` is `503`; no `ACCOUNT_INTERNAL_TOKEN` -> internal routes `401`. `BETTER_AUTH_SECRET` is required outside dev.
- Matches (F2): `POST /api/account/internal/matches` validates with `parseMatchRecordInput` (`400` on any failure, nothing stored) and upserts on `room_key` (first write wins: `created` / `duplicate`, both `200`); a seat whose `userId` has no `user` row is stored as an anonymised guest. `GET /api/account/matches` is the caller's own history, newest first (`before` = exclusive `finishedAt` ms, `limit` 1..50, default 50, anything else `400`); the entry `id` is the room key and no user id is returned. Deleting an account sets `match_player.user_id` to `NULL` and the nickname to "Đã xoá" (the record stays). Logs carry status, reason and counts only.
- Account deletion runs every eraser in `erase.ts` (`ERASERS`, appended by feature units: V1 avatars and F2 matches are in) BEFORE Better Auth deletes the user; an eraser that throws aborts the deletion. Erasers are idempotent. Both `DELETE /api/account/me` and Better Auth's `/api/auth/delete-user` go through it (`session.freshAge` is `0`: a Google-only user has no password to re-enter).
- Migrations: Better Auth's tables are created first (`getMigrations`), then ours. Numbers are reserved per unit: `001` core (A1), `010` matches (F2, done), `020` avatars (V1, done). A unit adds its `.sql` file and ONE line in `migrations/index.ts`. Never edit an applied migration.
- Privacy: logs never contain e-mails, tokens, tickets, secrets, nicknames, avatar bytes or user ids; the Google name, e-mail and image stay inside Better Auth tables and never reach `Profile`. Telemetry of Better Auth is off. No outbound network calls unless `AVATAR_PROVIDER=gemini` (one HTTPS call per avatar to `generativelanguage.googleapis.com`, off by default).
- State is the SQLite file `DATA_DIR/account.db` (a Docker named volume in production) plus `DATA_DIR/backups/` snapshots. One writer process only.
- Port `3022` is claimed for this service. Dependencies: Bun, `better-auth` (exact pin, `package.json`) and `zod` (already a root dependency). Do not add others without the conductor.

## Work Guidance

- Add an endpoint as a `Route` in its own `routes/<area>.ts` module and list it in `routes/index.ts`; put SQL in a store file, not in the route.
- The production image copies only the bundle (no `node_modules`, no `RUN`): keep runtime files out of the code path (embed text like SQL via `import ... with { type: 'text' }`). If Better Auth ever stops bundling, the fallback is a production `node_modules` copy in the image, still without `RUN` steps.
- Tests mint sessions through Better Auth's internal adapter (`__tests__/helpers.ts`), never through Google; default tests need no network and no credentials.

## Verification

- `bun test account` (integration tests start the service on an ephemeral port with a temp SQLite file; `account-bundle.test.ts` builds the real bundle and starts it), plus `bun run typecheck` and `bun test`.
- `bun run account:build` bundles `dist/account/main.js`; `bun run account:dev` runs with `LEXCRAFT_DEV=1` on `127.0.0.1:3022` (data in `.data/account`, git-ignored).

## Child DOX Index

- `avatar/AGENTS.md` — the selfie avatar service: provider port and adapters, `Bun.Image` pipeline, quotas, stock avatars, ownership, sweep (plan V1)

Later units add their folders (`matches/`) and append bullets here.
