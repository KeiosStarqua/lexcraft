# src/core/packs/crossword

## Purpose

The Crossword rule pack: solve a puzzle on the shared board. Solo, no turns, no scoring, no dictionary. Rules are in the Crossword section of `DESIGN.md`.

## Ownership

Unit B (plan sections 5.2 and 8).

- `puzzle.ts` — Crossword puzzle v1 (`CrosswordPuzzle`), `parseCrosswordPuzzle` / `crosswordPuzzleProblems` (all validation), derived numbering (`deriveCrosswordGrid`: slots, numbers, `acrossAt` / `downAt`), alphabets (`crosswordAlphabet`: en, vi), `crosswordPuzzleBoard`, `crosswordBoardProblems`
- `samples.ts` — built-in puzzles (`CROSSWORD_SAMPLES`, `getCrosswordSample`): the `boardPresets` and the `puzzle=<id>` values
- `pack.ts` — `crosswordPack` (`set-letter`, `check`, `reveal`), state, serialize / deserialize, `crosswordSetupFromBoardFile` / `crosswordBoardFile` (Board file v2 with `pack: "crossword"`)
- `__tests__/` — puzzle validation, numbering, moves, persistence

## Local Contracts

- Implements `RulePack` (`../types.ts`) and keeps the `crosswordPack` export so the frozen registry does not change.
- Existing cell ids only: `blocked` = black, `plain` = white. `dictionaryNeeds` is mode `none`; randomness would go through `env.random` (none used).
- `SessionSetup.data` is `{ puzzle: <sample id> | <puzzle object> }`. With a sample id the puzzle defines the board (`/play` passes a default board that is ignored); with an object, `setup.board` must match its black cells exactly. `createState` replaces the setup with the resolved board, `languages: [puzzle.language]` and the inlined puzzle, so saves are self-contained.
- Numbering and entries are derived from the black cells, never stored. An entry has at least 2 white cells; every white cell must be in an entry; every entry needs a clue and every clue an entry.
- Pack state keeps the derived `puzzle`, `grid` and `solution` (never serialized) next to the saved `entries`, `marks`, `revealed`, `checksUsed`. The selected cell and direction are UI state in `features/play/packs/crossword`.
- Players: exactly 1 (`validateSetup` says so). Open questions Q1, Q2, Q9 are Locked in `DESIGN.md` (Keios, 2026-10-28).
- A `check` with nothing filled in its scope is refused (`nothing-to-check`) and does not count; `reveal` of cells that are all revealed is refused.

## Work Guidance

- Add a sample by appending to `CROSSWORD_SAMPLES` (hand-written, no third-party puzzle data); the tests validate every sample. A vi sample uses toneless letters and answers that are syllables of `public/dictionaries/vi.txt`.
- Rules changes go in `pack.ts` together with `DESIGN.md`.

## Verification

- `bun test src/core/packs/crossword` and `bun run typecheck`; `src/core/__tests__/pack-contract.test.ts` and `packs-regression.test.ts` run it with every other pack.

## Child DOX Index

No child docs.
