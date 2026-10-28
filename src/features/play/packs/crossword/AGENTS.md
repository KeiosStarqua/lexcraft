# src/features/play/packs/crossword

## Purpose

Screens of the Crossword pack: number labels, clue bar, letter keyboard, check and reveal buttons, clue list, solved screen. Today `index.tsx` is a stub (`createStubPackUi('crossword')`).

## Ownership

Unit B (plan section 5.2 and 8): UI, keyboard, clue bar, reducer and `session.test.ts`. Unit A created the stub and this doc.

## Local Contracts

- Exports `packUi: PackUi` from `index.tsx`; the frozen `pack-ui-registry.ts` already points here.
- Uses the board extension points (`cornerLabels`, `highlights`, `marks`, `cursor`) and `shared-ui`; does not edit `shared/board/**`, `shared-ui/**` or `pack-ui.ts` (send a request to the conductor).
- The selected cell and direction are UI state in this folder's reducer, not pack state.

## Work Guidance

Fill in when the UI is built.

## Verification

- `bun test src/features/play` and `bun run typecheck`.

## Child DOX Index

No child docs.
