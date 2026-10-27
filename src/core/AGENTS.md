# src/core

## Purpose

Lexcraft rules engine: plain TypeScript game model. Rules are defined in `DESIGN.md`; this code implements them exactly.

## Ownership

- `board/` — `Board`, size limits (5–25), `createDefaultBoard`, board JSON v1 (`serializeBoard`, `parseBoard`), editing helpers (`resizeBoard`, `clearBoard`, `ensureStartCell`, `hasStartCell`), compact share payload (`encodeBoardShare`, `decodeBoardShare`, `decodePlayableBoardShare`; format in `DESIGN.md`)
- `cells/` — cell effects (`letter-multiplier`, `word-multiplier`, `blocked`, `start`) and `CellTypeRegistry` with the locked default catalog
- `dictionary/` — `Dictionary` contract, normalization, stub and union dictionaries, language list (`DEMO_LANGUAGES` = en, vi), real word lists (`word-list.ts`: `loadDictionary`, `createLanguageDictionary`, `loadGameDictionary`, `WordListSource` port)
- `tiles/` — letter frequency tables, bag, seeded `Random`, shuffle
- `game/` — `GameState`, `createGame`, `placeMove` / `exchangeTiles` / `passTurn`, placement analysis (`place.ts`), scoring (`score.ts`)
- `rooms/` — **upcoming (plan R1, not created yet)**: pure room model for the temporary demo rooms (Beer House pilot, `DESIGN.md` "Temporary demo rooms"): room commands, per-seat `viewFor`, wire protocol, injected time and `Random`, a `RoomEngine` port in front of the game functions. It uses the unchanged Lexcraft rules, adds none, and is removable as a unit. Plan: `docs/plans/2026-10-27-demo-room-join.md`
- `__tests__/` — bun tests and shared test helpers
- `index.ts` — the only public surface; features import from `@/core`

## Local Contracts

- No React, Phaser, TanStack, DOM, or other browser/framework imports. `Math.random` is only the default for an injected `Random`.
- State is immutable. Actions return `{ ok: true, state }` or `{ ok: false, error }` and never throw for illegal moves; `createGame` and `createBoard` throw on invalid setup.
- Word validity comes only from the injected `Dictionary`; cell behaviour only from the injected `CellTypeRegistry`.
- Letters carry no point values. Do not add Scrabble tile values, bag counts, or premium-square scoring.
- Word lists come in through the `WordListSource` port; core never fetches or reads files. Lookup keys always go through `normalizeWord` / `stripTones` (no second normalization). Tests use `createStubDictionary` when they need permissive acceptance and the committed lists (`readWordListFile` in `__tests__/helpers.ts`) for dictionary behaviour.
- A change to a rule, table, or scoring formula must update `DESIGN.md` in the same change. The share payload indexes `DEFAULT_CELL_TYPES` in order, so reordering or inserting catalog entries breaks existing links (a test pins the order); append only, and revise the payload version if the bit width must grow past 8 types.

## Work Guidance

- Add a cell effect by extending `CellEffect` and the helpers in `cells/cell-type.ts`, not by special-casing ids.
- Add a language by adding a frequency table in `tiles/letter-tables.ts`, listing it in `DEMO_LANGUAGES`, and committing a word list in `public/dictionaries/` with its notice and `DESIGN.md` entry.

## Verification

- `bun test` and `bun run typecheck`.

## Child DOX Index

No child docs.
