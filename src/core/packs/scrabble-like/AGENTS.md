# src/core/packs/scrabble-like

## Purpose

The Scrabble-like rule pack (rack-and-premium word game with letter values). "Scrabble-like" is an internal id only; it is never Lexcraft branding. Today `index.ts` is a stub from `createStubPack` that fails `validateSetup` with "not implemented".

## Ownership

Unit C (plan section 5.3 and 8): pack, tile tables, scoring, tests in `__tests__/`. Unit A created the stub and this doc.

## Local Contracts

- Implements `RulePack` (`../types.ts`) and keeps the `scrabbleLikePack` export so the frozen registry does not change.
- Reuses `../shared` placement geometry with its own scorer; tile tables and values stay in this folder (`tables.ts`), not in shared or Lexcraft code.
- Its rules are never presented as Lexcraft rules. Open questions Q3 to Q8 are answered in the Scrabble-like section of `DESIGN.md` as Proposed, and become Locked only after Keios approves.

## Work Guidance

Fill in when the pack is built.

## Verification

- `bun test src/core` and `bun run typecheck`; contract tests arrive with unit E.

## Child DOX Index

No child docs.
