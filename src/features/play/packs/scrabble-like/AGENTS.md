# src/features/play/packs/scrabble-like

## Purpose

Screens of the Scrabble-like pack (internal id; the UI label is "Word Rack", plan Q3 Proposed): rack with value subscripts, blank picker, score-preview chip, full-rack toast, itemized end screen, hand-off cover. The UI never says "Scrabble".

## Ownership

Unit C (plan section 5.3 and 8). Files:

- `session.ts` — `WordRackSession` (the pack's `ScrabbleLikeSession` plus staging: selected rack slots, pending tiles, blank prompt, toast, hand-off) and the pure `wordRackReducer` that drives `scrabbleLikePack.applyMove`; `previewScore`, `rackTiles`, `wordRackMessages`
- `controls.tsx` — rack panel binding (shared-ui `RackPanel` with value subscripts), fixed-height score chip / toast row, `BlankPicker` sheet, `EndScreen` (itemized rack adjustments plus the shared winner panel)
- `hud.tsx` — score bar with the bag size
- `index.tsx` — exports `packUi` (`createSession`, board view cached per board, `boardTiles` with `values`, hand-off)
- `session.test.ts` — reducer tests

## Local Contracts

- Exports `packUi: PackUi` from `index.tsx`; the frozen `pack-ui-registry.ts` already points here.
- Reuses `shared-ui` (rack, score bar, turn screens); does not edit them, `shared/board/**` or `pack-ui.ts` (send a request to the conductor).
- Rules only in `@/core`: the reducer stages input and calls `scrabbleLikePack.applyMove` / `scoreMove`. The score chip is `scoreMove` (no dictionary check); Play still validates words.
- A blank is a rack tile shown as `?` (value 0); tapping a cell with it open the picker, and the chosen letter is the face letter. An occupied cell is never a target (the pack fills gaps from the board itself).
- The chip/toast row has a fixed height so the board does not resize (and re-fit) when it appears.
- Racks are secret only through the hand-off cover, as in Lexcraft.

## Work Guidance

- Touch targets at least 44px; Phosphor icons only; follow the Apple HIG notes in the root `AGENTS.md`.

## Verification

- `bun test src/features/play` and `bun run typecheck`; live check: `/play?mode=scrabble-like&names=["Ann","Bo"]&languages=["en"]` (JSON-encoded params) at 390×844 and 1280×800.

## Child DOX Index

No child docs.
