# src/core/packs/crossword

## Purpose

The Crossword rule pack (solve a puzzle on the shared board). Today `index.ts` is a stub from `createStubPack` that fails `validateSetup` with "not implemented".

## Ownership

Unit B (plan section 5.2 and 8): pack, puzzle parsing and numbering, samples, tests in `__tests__/`. Unit A created the stub and this doc.

## Local Contracts

- Implements `RulePack` (`../types.ts`) and keeps the `crosswordPack` export so the frozen registry does not change.
- Uses existing cell ids only (`blocked` = black, `plain` = white); no dictionary (`dictionaryNeeds` mode `none`); randomness only through `env.random`.
- Open questions Q1, Q2, Q9 are answered in the Crossword section of `DESIGN.md` as Proposed, and become Locked only after Keios approves.

## Work Guidance

Fill in when the pack is built.

## Verification

- `bun test src/core` and `bun run typecheck`; contract tests arrive with unit E.

## Child DOX Index

No child docs.
