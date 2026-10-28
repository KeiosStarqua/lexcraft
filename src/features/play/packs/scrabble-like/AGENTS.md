# src/features/play/packs/scrabble-like

## Purpose

Screens of the Scrabble-like pack: value subscripts, blank picker, score-preview chip, full-rack toast, itemized end screen. Today `index.tsx` is a stub (`createStubPackUi('scrabble-like')`). The UI never says "Scrabble"; the label is plan Q3.

## Ownership

Unit C (plan section 5.3 and 8): UI, blank picker, score chip, reducer and tests. Unit A created the stub and this doc.

## Local Contracts

- Exports `packUi: PackUi` from `index.tsx`; the frozen `pack-ui-registry.ts` already points here.
- Reuses `shared-ui` (rack, score bar, turn screens) and `packs/lexcraft/session.ts` patterns; does not edit them, `shared/board/**` or `pack-ui.ts` (send a request to the conductor).
- Value subscripts use `RackTileView.value`, `BoardTiles.values` and `PendingTileView.value`.

## Work Guidance

Fill in when the UI is built.

## Verification

- `bun test src/features/play` and `bun run typecheck`.

## Child DOX Index

No child docs.
