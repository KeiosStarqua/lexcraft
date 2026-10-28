# src/features/avatar

## Purpose

Client side of the selfie avatar (Beer House Phase 1, plan unit V2: `docs/plans/2026-10-28-beer-house-phase1.md` V2; `DESIGN.md` "Selfie avatar"; service contract in `account/avatar/AGENTS.md`): the `Avatar` display and the `/avatar` studio for guests and signed-in players. Optional: nothing else needs it, and the service being down only hides the studio.

## Ownership

- `avatar.tsx`, `initials.ts` — `Avatar`: round, 1:1 (`aspect-square`, fixed width and height), image or initials. It is `role="img"` named after the nickname unless `decorative` (use that when the nickname is written beside it). The image has `loading="lazy"` and `decoding="async"`. Used by the account chip and page, and by the rooms lobby, score bar and game over (V3, via optional `avatars` props)
- `avatar-page.tsx` (+ `routes/avatar.tsx`) — `/avatar`: language toggle (reuses `features/account` `useLang` and `LangToggle`) around the studio. `avatar-entry.tsx` — the link from `/account` (guest and signed-in) and Settings; hidden while the session loads or the service is down
- `avatar-studio.tsx` — the one stateful screen: steps `home` -> `consent` -> `pick` -> `crop` -> `job`. Holds the picked photo, the encoded selfie and the consent ticks in memory only; `leaveFlow` drops them. Home shows the current avatar, remove (two-step), "create from a selfie" (only when `config.avatarGeneration`), and the stock picker
- `consent.ts`, `consent-sheet.tsx` — consent gating (pure) and the sheet. Two boxes, both start unticked; the 18+ line is a note instead of a box once affirmed (profile `ageAffirmedAt`, or device key `lexcraft.age18`, which a later 18+ question such as Friendly Bet may read)
- `crop.ts` (pure sizing math), `reencode.ts` (decode, canvas draw, JPEG re-encode; drops EXIF), `crop-step.tsx` (live preview in a circle, zoom and pan sliders)
- `job.ts` (pure state machine), `job-runner.ts` (upload + polling with injected deps, `startGeneration` is where consent gating happens, `resumeGeneration`, `browserRunnerDeps`), `generation-panel.tsx` (progress, every failure, preview with use / make another / throw away)
- `avatar-api.ts` — same-origin calls with injectable `fetch` (upload, job, stock list, attach, detach, delete, 18+ affirmation) and the client types for the routes not in the A0 `AccountApi` table (`StockAvatarsResponse`)
- `guest-record.ts` — the guest's `{ id, deleteKey }` in `localStorage` (`lexcraft.avatar.guest`), a stock avatar has `deleteKey: null`; `attach-offer.tsx` offers to move it onto the account after sign-in; `stock-picker.tsx`
- `copy.ts` — vi/en copy (`DAILY_USER_TRIES` pins the "5 per account per day" wording to the plan)

## Local Contracts

- No network call before consent: `startGeneration` refuses unless the photo tick is on and 18+ is ticked or already affirmed. The consent text names Google (Gemini API), says the selfie is not kept, the 55-day abuse retention, no training, 18+ and the daily limit; no box is pre-ticked. If the provider changes, change `copy.ts`, `account/features/privacy-copy.ts` and the server together (a test pins Google/Gemini/55/18 in both)
- The selfie exists only in this tab's memory: cropped square, at most 768 px, re-encoded to JPEG (EXIF gone) under 2 MiB, sent once with `X-Selfie-Consent: v1`, kept only so "make another" can resend it. Cancel stops polling; the server cannot cancel, so a cancelled job may still produce an unattached avatar
- Server messages are never shown; wording comes from `copy.ts`. A failed job does not use a try (server rule); "make another" does
- Replacing an avatar deletes the old one best-effort (stock avatars are skipped, they are shared and not deletable). A signed-in user attaches with `PUT /profile/avatar`; a guest saves the record
- Camera: a `capture="user"` file input plus a plain file input; denial or cancel leaves the file pick available. No `getUserMedia`
- Touch targets at least 44 px, Phosphor icons only, vi/en parity (test). Do not touch `account/avatar/` (server) or the rooms files from here

## Work Guidance

- Keep math in `crop.ts`, state in `job.ts`, I/O in `job-runner.ts` and `avatar-api.ts`; components render. Add copy to both languages.

## Verification

- `bun test src/features/avatar` (crop math, consent gating, job state machine and runner with a fake clock, API mapping, guest record, copy parity and consent facts, `Avatar` markup), `bun run typecheck`.
- Live without a key: `LEXCRAFT_DEV=1 AVATAR_PROVIDER=fake bun run account:dev` + `bun run dev`, open `/avatar` at 390x844 (dev sign-in on `/account` for the signed-in path).

## Child DOX Index

No child docs.
