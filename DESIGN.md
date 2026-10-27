# Lexcraft Design

Design for the Lexcraft **demo**. Decisions marked **Locked** are approved and must not be changed without Keios's approval. Anything marked **Open** is an implementation detail not yet decided; do not guess it, record the choice here when made.

## Concept

Lexcraft is a crossword-style board game. Players place words on a shared board so they interlock like a crossword. The board is customizable: size, layout, and special cells are configurable rather than fixed.

It is **not** Scrabble. Lexcraft does not use Scrabble's tile bag, letter values, or premium-square scoring. Any rule not listed here is undecided and must be specified here before being implemented.

## Goals

- A clear, fun crossword-style game on a configurable board.
- Board customization (including a real board editor) as a core feature.
- Playable on phones through the browser; installable and playable offline as a PWA.

## Locked decisions (demo)

### Board

- Default size is 15×15.
- Custom width × height is allowed. Exact min/max limits are **Open**.
- Pan and zoom are required: 2–3 finger gestures on mobile, mouse/wheel/keyboard equivalents on desktop.

### Special cells

- A full, configurable cell system, not a fixed set of hard-coded cell types.
- A board editor ships with the demo. It is complete enough to author, edit, and play custom boards; it is not a stub.
- The exact catalog of cell types and the multiplier table are **Open** (see below).

### Players

- 1–4 local players: solo or pass-and-play on one device.

### Dictionary

- Multi-language support.
- The player chooses the language(s) at game start.
- Dictionary sources, formats, and licensing are **Open**.

### Scoring and game end

- Score comes from word length plus cell multipliers.
- The game ends when no legal plays remain or tiles are exhausted. The highest score wins.
- What "tiles" are in Lexcraft (supply, draw, rack) is **Open**. It must be defined here as Lexcraft's own mechanic, not copied from Scrabble.

### Boards: save and share

- Boards are saved and shared as JSON, either as a file or as a link.
- The JSON schema and versioning are **Open**.

### Platform and delivery

- Mobile web / PWA first; desktop browsers must work too.
- The demo is an offline-capable PWA hostable on the web.
- No online multiplayer in the demo.

### Out of scope for the demo

- AI opponents or AI variants (planned later).
- Native mobile or desktop apps.
- Scrabble clones or Scrabble rules.
- Accounts and matchmaking.
- Online multiplayer.

## Technical direction

### Locked

- **Language:** TypeScript.
- **Game board rendering:** Phaser 3, used for the board (rendering, pan/zoom, input, animation).
- **App UI and data:** TanStack (Router for navigation, Query for async state, others only if needed) for menus, settings, and board editor screens.
- **Separation:** the rules engine is plain TypeScript, independent of Phaser and the UI. It holds game state, move validation, and scoring, so it can be tested alone and reused later (e.g. by AI).
- **Platform:** mobile web / PWA first.
- **Package manager:** bun.
- **Framework and bundler:** TanStack Start in SPA mode (static client build, no SSR) on Vite. UI is Tailwind CSS plus shadcn/ui-style components, with Phosphor Icons.
- **Hosting:** static build served by nginx in a Komodo stack on the OpfaOS EC2, behind host Caddy and Cloudflare at `lexcraft.openfarmgroup.com`. Details in `docs/deploy.md`.
- **PWA:** web manifest in `public/` and a Workbox service worker generated after the build (`scripts/build-sw.ts`) that precaches the static build and falls back to `/_shell.html`.

### Open

- Test runner.
- Backend (the demo is offline-first; whether any backend is needed at all, e.g. for link sharing, is undecided).
- Exact multiplier table and cell-type catalog.
- Dictionary sources and storage (bundled vs downloaded, size budget for offline use).
- Board JSON schema and size limits.
- Tile supply and turn structure details.
- Persistence mechanism for saved games and boards (e.g. IndexedDB).

## Later (not in the demo)

- AI opponents/variants, built on the plain-TypeScript rules engine.
- Online multiplayer, accounts, and community board sharing.
- Native apps.
