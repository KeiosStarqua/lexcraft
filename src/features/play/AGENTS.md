# src/features/play

## Purpose

The `/play` feature: a pack-driven local game screen. A generic shell mounts the screens of the chosen rule pack (`mode`), loaded lazily. Lexcraft, Crossword and Word Rack (the `scrabble-like` pack) are playable.

## Ownership

- `play-page.tsx`, `play-game.tsx`, `play-setup.ts`, `play-board.ts`, `play-error.tsx`, `search-schema.ts`, `index.ts` — the shell: URL params to `SessionSetup`, dictionary loading, pack UI lookup, board and tap wiring. No rules.
- `pack-ui.ts` (the `PackUi` contract) and `pack-ui-registry.ts` (pack id to lazy `./packs/<id>`; `packUiQueryOptions`) — frozen after unit A for units B, C and D.
- `shared-ui/` — pieces any rack-and-board pack can reuse: `ScoreBar`, `StatusLine`, `RackPanel` (generic over tile views and actions), `HandoffOverlay`, `GameOverPanel`, `createStubPackUi` (placeholder for a pack without screens yet; no pack uses it today). Importable by packs, changed only through the conductor. `ScoreBar` and `GameOverPanel` take an optional `avatars` (avatar id per player index, `null` = initials) drawn with `features/avatar` `Avatar`; omitted (local play) the markup is exactly as before. `test-router.tsx` is a test-only helper (`renderWithRouter`) for markup with `Link`s; `avatars.test.tsx` pins both modes.
- `packs/lexcraft/` — the Lexcraft screens: `session.ts` (pure reducer over `GameState` plus staging; drives `lexcraftPack.applyMove`) and `session.test.ts`, session-bound wrappers (`hud.tsx`, `rack-panel.tsx`, `turn-screens.tsx`), and `index.tsx` exporting `packUi`.
- `packs/crossword/`, `packs/scrabble-like/` — the Crossword and Word Rack screens; each has its own `AGENTS.md`.
- `session.ts`, `hud.tsx`, `rack-panel.tsx`, `turn-screens.tsx` at this level are compatibility re-exports for `features/rooms`; delete them when rooms imports the Lexcraft paths directly.

## Local Contracts

- The shell and `shared-ui` know no rules; a pack UI reducer stages input and only calls `RulePack.applyMove`, then maps events to text with `messages`.
- `boardView(session)` must return the same object while the static view does not change (the Phaser board redraws when identity changes); the Lexcraft UI caches one per board.
- `/play` search params: `mode` (default `lexcraft`, so old links keep working), `puzzle`, `names`, `languages`, `width`, `height`, `board`. The loader checks the board, loads word lists only when the pack's `dictionaryNeeds` says `validate-words`, then runs `validateSetup` (a setup the pack refuses shows "Cannot start the game").
- A `board` payload made for another pack (share payload v2) is refused; a v1 payload plays in any mode. Lexcraft keeps its start-cell message.
- Each `packs/<id>/index.tsx` exports `packUi: PackUi`. Adding a pack adds one line to `pack-ui-registry.ts`.

## Work Guidance

- Use shared-ui for rack, score bar and turn screens instead of copying them. Keep touch targets at least 44px and follow the Apple HIG guidance in the root `AGENTS.md`.

## Verification

- `bun test src/features/play` and `bun run typecheck`; `bun run build` for the lazy chunks. Lexcraft regression: `/play` with and without `board=` behaves as before.

## Child DOX Index

- `packs/crossword/AGENTS.md` — Crossword UI (unit B): clue bar, keyboard, check / reveal sheets
- `packs/scrabble-like/AGENTS.md` — Scrabble-like UI (unit C): Word Rack screens, blank picker, score chip
