# src/features/account

## Purpose

Client side of optional accounts (Beer House Phase 1, plan unit A3: `docs/plans/2026-10-28-beer-house-phase1.md` 4.1; `DESIGN.md` "Accounts and profiles"): the account chip, Google sign-in control with the in-app-browser guard, `/account` and `/privacy`. Guests are never blocked or asked to sign in; every account feature degrades to guest mode.

## Ownership

- `account-chip.tsx` — the one chip of Home and Settings: nickname + avatar link to `/account` when signed in, the Google control for a guest, nothing for a guest when `config.google` is `false` or the service is down
- `sign-in-control.tsx`, `in-app-hint.tsx` — Google button (full-page redirect back to the same page); in a webview (`detectCurrentInAppBrowser`) it is the open-in-Safari/Chrome hint with a copy-link button and OAuth is never started
- `account-page.tsx` (+ `nickname-form.tsx`, `delete-account.tsx`, `dev-sign-in.tsx`, `lang-toggle.tsx`) — `/account`: guest card, service-down card (the only place that says so), nickname edit, avatar section (the `AvatarEntry` link to `/avatar`, also on the guest card), sign out, delete with confirmation. `dev-sign-in` is mounted only under `import.meta.env.DEV` (needs `bun run account:dev`)
- `privacy-page.tsx`, `privacy-copy.ts` — `/privacy`, static vi/en, no network
- `settings-account-card.tsx` — the Settings entry
- `copy.ts`, `lang.ts` — vi/en copy for account flows (`Copy` type keeps both in step; language from `navigator.languages`, remembered in `lexcraft.account.lang`); `nickname.ts` — `checkNickname`, the one-time guest-nickname offer (`lexcraft.account.nickname-offer`)
- `history/` — F4 stub (`MatchHistory` renders nothing); F4 owns its contents
- Session, config and the Better Auth client live in `src/shared/auth/`; the `Avatar` display and the `/avatar` studio live in `src/features/avatar/` (see its `AGENTS.md`; it reuses this folder's `lang`, `LangToggle`, `fill` and the guest-nickname key)

## Local Contracts

- Session truth is `GET /api/account/profile` (`200` signed in, `401` guest, anything else = service down = guest). Never gate a route on it.
- Copy is a vi/en draft for Keios, not legal advice; `privacy-copy.ts` must stay true to what `account/` stores. No game-rule wording in these files (a test rejects "Scrabble").
- Touch targets at least 44px, Phosphor icons only, labelled controls.
- The Better Auth client is imported lazily in `shared/auth/auth-client.ts` only; this folder calls `signInWithGoogle` / `signOutOfAccount` and the `account-api` helpers.

## Verification

- `bun test src/features/account src/features/avatar src/shared/auth` (nickname checks, copy parity, initials, session states, in-app browser table, account API helpers).
- Smoke by hand: `bun run account:dev` + `bun run dev`, open `/account` (dev sign-in card), reload, sign out, delete.

## Child DOX Index

No child docs.
