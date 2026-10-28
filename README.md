# Lexcraft

Lexcraft is a customizable crossword board game. Players build words on a shared board in crossword style, and the board itself can be customized (layout, size, special cells, rules to be defined in `DESIGN.md`).

Lexcraft is **not** Scrabble. It does not copy Scrabble's tile bag, scoring, or rules. Its own rules are defined in this repo as the design evolves.

AI opponents/variants are planned for later and are not part of the first version.

## Status

Demo app skeleton. The app shell, routes (Home, New Game setup, Play, Board Editor, Settings), a Phaser board with pan/zoom (placeholder 15×15 grid), a cell type registry with the locked catalog, the offline PWA shell, and a tested core rules engine (`src/core`: letter bag and racks, place/exchange/pass, scoring, end of game, board JSON v1) are in place. Offline en and vi dictionaries (`public/dictionaries`, loaded when a game starts) are in. `/play` is a working local pass-and-play game (staged tiles on a Phaser board, rack, place/exchange/pass, scores, pass-the-device screen, game over). A board editor is in place (`/editor`: paint cells, resize 5–25, undo/redo, download/open Board JSON v1, copy a share link, play the board). The app has three game modes on one shared board and session schema, each a rule pack: **Lexcraft** (the locked demo rules), **Crossword** (solo puzzle solving with clues, check and reveal) and **Word Rack** (a rack-and-premium word game; internal id `scrabble-like`, rules Locked in `DESIGN.md`); Home and New Game pick the mode, and a contract test suite runs every pack (plan: `docs/plans/2026-10-27-multi-mode-rule-packs.md`). The demo scope is locked in `DESIGN.md`. No AI in the demo. Online multiplayer is out of scope except a **temporary demo rooms** path (create/join a room from two phones, for the Beer House pilot; locked in `DESIGN.md`, planned in `docs/plans/2026-10-27-demo-room-join.md`; the core, server and client (`/rooms`) are built and deployed; a live two-phone test ran on emulated phones, the real-phone run is still to do, see the plan's "R6 results"). Beer House Phase 1 is built and rehearsed locally (`docs/plans/2026-10-28-beer-house-phase1.md`, results in its section 12): optional Google sign-in (Better Auth) with profile and nickname, Friendly / Friendly Bet agreements in rooms, match history on `/account` and a selfie avatar (stock avatars by default), all guest-safe and none of it a game rule. The pure contracts live in `src/core/account`, the service in `account/` (run with `bun run account:dev`), the screens in `src/features/account`, `avatar` and `rooms`. Google sign-in, the Gemini avatar provider, a real two-phone venue run and the legal review of the privacy copy still wait on a human (plan section 12); a one-page venue script is in `docs/venue-script.md`.

## Stack

- **Language:** TypeScript (strict)
- **App:** TanStack Start (SPA mode) + Router + Query + Form, Zod
- **UI:** Tailwind CSS 4, shadcn/ui-style components, Phosphor Icons
- **Game board:** Phaser 3
- **PWA:** installable, offline app shell via a Workbox service worker
- **Package manager:** bun

The rules engine in `src/core` is plain TypeScript, independent of Phaser and the UI.

## Run

```bash
bun install
bun run dev        # dev server on http://localhost:3000
bun run build      # production build into dist/client, plus the service worker
bun run preview    # serve the production build locally (try the PWA / offline mode here)
bun run typecheck  # tsc --noEmit
bun test           # core rules engine, rooms server and account service tests (bun:test)
bun run account:dev   # account service on 127.0.0.1:3022 (dev sessions, no Google needed)
bun run account:build # bundle the account service into dist/account/main.js
bun run dictionaries  # regenerate public/dictionaries (needs network; output is committed)
```

The service worker is only registered in production builds, so test offline behavior with `build` + `preview`. Known: `vite preview` does not rewrite deep links such as `/editor#board=...` to the SPA shell (open `/` and navigate, or use `bun run dev`); production nginx does rewrite them.

## Hosting

`bun run build` produces a static site in `dist/client` (no server needed). It is deployed to the OpfaOS EC2 as a Komodo stack behind Caddy at https://lexcraft.openfarmgroup.com with `./deploy.sh` (see `docs/deploy.md`). Any other static host works too: rewrite unknown paths to `/_shell.html` (SPA fallback) and serve over HTTPS so the service worker and install prompt work.

## Layout

- `src/core` — plain TypeScript rules engine (board, cell types, dictionary contract, tiles/bag, shared session schema, rule packs: Lexcraft, Crossword, Word Rack) plus the pure rooms and account contracts
- `src/features` — feature modules (home, game-setup, play, board-editor, settings, rooms)
- `src/shared` — shared UI, utilities, PWA helpers, dictionary loading (`dictionaries/`), the Phaser board and its React hook (`board/`)
- `public/dictionaries` — committed en/vi word lists and `NOTICE.txt` (licenses)
- `src/routes` — TanStack Router file routes (thin; they render feature pages)
- `server/` — temporary demo rooms server (Bun)
- `account/` — account service (Bun, Better Auth, SQLite)
- `deploy/`, `deploy.sh`, `docs/deploy.md` — OpfaOS deploy (nginx image, Komodo stack, Caddy site)

## Opening the repo

Start with:

- `README.md` — this file
- `DESIGN.md` — high-level product and technical design
- `AGENTS.md` — guidance for coding agents working in this repo
