# src/features/play/packs/crossword

## Purpose

Screens of the Crossword pack: entry numbers on the board, clue bar, letter keyboard, Clues / Check / Reveal sheets, solved panel. Rules live in `src/core/packs/crossword`; this folder only stages input.

## Ownership

Unit B (plan sections 5.2 and 8).

- `session.ts` — pure reducer over `CrosswordSession` plus the UI-only `Cursor` (cell and direction), `createSession`, `crosswordMessages`; every change to the puzzle goes through `crosswordPack.applyMove`
- `board-data.ts` — `crosswordBoardView` (corner numbers, tinted entry / cursor / revealed cells; cached per board and highlight so identity is stable) and `crosswordBoardTiles` (letters, check marks, cursor)
- `controls.tsx` — `CrosswordControls`: clue bar, on-screen keyboard (puzzle alphabet), Clues / Check / Reveal sheets, solved panel, and the physical keyboard hook
- `hud.tsx` — title, progress, checks used, letters revealed
- `sheet.tsx` — modal sheet (bottom on a phone, centered on desktop; Escape and outside tap close)
- `index.tsx` — exports `packUi: PackUi` (the frozen `pack-ui-registry.ts` already points here)
- `session.test.ts` — reducer and board-data tests

## Local Contracts

- Uses the board extension points (`cornerLabels`, `highlights`, `marks`, `cursor`) and does not edit `shared/board/**`, `shared-ui/**` or `pack-ui.ts` (send a request to the conductor). The cursor and direction are UI state here, not pack state.
- Physical keys are registered on `window` in the capture phase while no sheet is open: letters, Backspace / Delete, arrows, Escape (blur). Tab / Shift+Tab (next / previous clue) and Space (across / down) only act while the board has focus, so the buttons stay reachable by keyboard. A letter outside the puzzle alphabet is shown as an error message, never written.
- Check results are marked with an outline plus a slash on wrong cells (not colour alone); revealed cells are tinted and locked.
- Touch targets are at least 44px; icons are Phosphor.

## Work Guidance

- A new action goes into `CrosswordAction`, the reducer, then a control; keep rules in the core pack.

## Verification

- `bun test src/features/play` and `bun run typecheck`.
- Live: `bun run dev`, open `/play?mode=crossword&puzzle=mini-en-1` (and `mini-vi-1`) at 390x844 and 1280x800.

## Child DOX Index

No child docs.
