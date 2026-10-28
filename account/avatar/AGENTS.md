# account/avatar

## Purpose

The selfie avatar service (Beer House Phase 1, plan unit V1: `docs/plans/2026-10-28-beer-house-phase1.md` 4.3; research `docs/research/2026-10-28-avatar-provider.md`; `DESIGN.md` "Selfie avatar"). It turns one consented selfie into a 256 px WebP in one fixed house style, stores only that image, and serves stock avatars when generation is off or refused. Part of the account service; the client is `src/features/avatar/` (V2).

## Ownership

- `service.ts` — `createAvatarService(deps)`: the only place that knows the job lifecycle (reserve quota -> `pending` row -> background provider call with a hard deadline -> pipeline -> `ready`/`failed`), ownership checks, sweep, stock seeding. Routes call it and never touch SQL or the provider
- `stylizer.ts` — the `AvatarStylizer` port, `StylizeError`, `PROVIDER_TIMEOUT_MS` (45 s); `gemini.ts` — the Gemini adapter (`fetch`, `store: false`, one call, no retry); `fake.ts` — dev-only procedural stand-in; `provider.ts` — `selectStylizer` from `AVATAR_PROVIDER` plus test overrides
- `style.ts` — `STYLE_ID` (`lexcraft-pub-v1`) and `STYLE_PROMPT`; `pipeline.ts` — magic-byte `sniffImage` for uploads and `finalizeAvatar` for provider images (`Bun.Image`, 256 px, WebP, 64 KB cap); `upload.ts` — bounded body reader (2 MiB)
- `quota.ts` — reserve/release counters; `store.ts` — all SQL of `avatar` and `avatar_usage` (plus the `profile.avatar_id` update inside `attach`/`remove`); `eraser.ts` — the account-deletion eraser (registered in `../erase.ts`); `render.ts` + `stock.ts` — code-drawn avatars and the 8 stock avatars with fixed ids
- `index.ts` — public surface; `__tests__/` — `avatar-units`, `avatar-service` (HTTP integration), `gemini-live` (skipped unless asked), shared `helpers`
- Outside this folder: `../routes/avatar.ts` (the HTTP routes), `../migrations/020_avatar.sql`, one line each in `../migrations/index.ts` and `../erase.ts`, the service wiring in `../server.ts`

## Local Contracts

- Routes: `POST /api/account/avatar` (raw image body, `Content-Type` jpeg/png/webp, `X-Selfie-Consent: v1`, answers `202 {jobId, deleteKey}`; `deleteKey` is `null` for a signed-in uploader), `GET /avatar/jobs/:jobId`, `GET /avatar/:id.webp` (immutable cache), `GET /avatar/stock` (`{avatars: AvatarId[]}`, additive: not in the A0 `AccountApi` table), `DELETE /avatar/:id` (session owner, or JSON `{deleteKey}`; stock is never deletable), `PUT /profile/avatar` (attach; a guest avatar needs its `deleteKey` and becomes the user's, `{avatarId: null}` detaches).
- Provider off (`AVATAR_PROVIDER=off`, the default, or `gemini` without `GEMINI_API_KEY`): upload answers `503`, `/config` says `avatarGeneration:false`, stock avatars and attach still work. `fake` is accepted only with `LEXCRAFT_DEV=1`. Do NOT set `gemini` in production until the research gates G1-G5 pass.
- The selfie exists only in memory for one request and one provider call. It is never decoded here (browser re-encodes; provider gets it as is), never written to a table, file, snapshot, log line or error message (a test greps the data dir and the logs for a marker). The provider image is never stored; only the 256 px WebP is. Logs carry outcome, provider name, status, byte counts and milliseconds, never ids, keys or text from the provider.
- Quota (Q6): 5 generations per signed-in user and 10 per guest bucket per day, plus the global `AVATAR_DAILY_CAP`; day = local Vietnam day (UTC+7). A slot is reserved at upload and given back on any failure (timeout, provider error, blocked, unusable image, stuck). `attempts` (2 x cap) is never given back: a failed call may still bill. Over a limit: `429` with `X-Avatar-Quota: user|guest|global`, `X-Avatar-Fallback: stock`, and a message that names stock avatars. At most 2 jobs per quota key and 4 in total run at once (`503` + `Retry-After`). Counters hold salted hashes, no raw IP or user id.
- The guest bucket key is the `cf-connecting-ip` header (`server.ts` adds the socket address when the request did not come through Cloudflare).
- Jobs are in memory; a pending row older than 2 minutes, or left by a dead process, is failed by the sweep and its slot returned. Failed rows are deleted after a day.
- A new look is a new style constant (`lexcraft-pub-v2`); stored avatars keep their `style`.

## Work Guidance

- Add a provider as another `AvatarStylizer` adapter and a `selectStylizer` case; keep the service untouched. The adapter must not log, store or retry.
- Keep SQL in `store.ts`, HTTP in `../routes/avatar.ts`, rules in `service.ts`.
- Default tests use fakes only: no network, no key. Stock avatars render once per process (a few hundred ms).

## Verification

- `bun test account/avatar`, `bun test account`, `bun run typecheck`.
- Live contract check against Gemini (one image, about US$0.04), never in the default run: `AVATAR_LIVE_TEST=1 GEMINI_API_KEY=... bun test account/avatar/__tests__/gemini-live`.
- Local studio run without a key: `LEXCRAFT_DEV=1 AVATAR_PROVIDER=fake bun run account:dev`.

## Child DOX Index

No child docs.
