# src/core/packs/scrabble-like

## Purpose

The Scrabble-like rule pack: a rack-and-premium word game with letter values, blanks, a full-rack bonus and an end-of-game rack adjustment. "Scrabble-like" is an internal id only; the UI label is "Word Rack" (plan Q3, Locked) and the pack is never Lexcraft branding. Rules and Q3 to Q8 are in `DESIGN.md` ("Pack: Scrabble-like", all Locked, Keios 2026-10-28).

## Ownership

Unit C (plan section 5.3 and 8). Files:

- `pack.ts` — `scrabbleLikePack` (`RulePack`): setup validation, `createState`, `applyMove` (place / exchange / pass), `finish` (end adjustment), `scoreMove` preview, serialize / deserialize
- `play.ts` — `analyzePlay` (shared geometry, then rack, then dictionary), `scoreWordWith`, rack helpers (`takeFromRack`, `rackValue`, `tileValue`)
- `tables.ts` — per-language tile distribution and values (`EN_TILES`, `VI_TILES`, `buildTileSet`, `createTileBag`, blanks); pack data only
- `config.ts` — `ScrabbleLikeConfig` (`fullRackBonus`, `exchangeMinBag`, `maxScorelessTurns`, `endAdjustment`), defaults, `parseScrabbleLikeConfig`
- `boards.ts` — the 15×15 premium preset (`PREMIUM_15_ID`, `createPremium15Board`, `presetBoard`) and `withModeBoard` (swaps the plain default 15×15 board for the preset at `createState`)
- `types.ts` — pack state, move and session types, `EndReport`
- `__tests__/` — score (hand computed), rules, tables, serialize, and `lexcraft-unchanged` tests

## Local Contracts

- Implements `RulePack` (`../types.ts`) and keeps the `scrabbleLikePack` export so the frozen registry does not change.
- Reuses `../shared` placement geometry with its own scorer; tile tables and values stay in this folder, never in `shared/`, `lexcraft/` or `core/tiles`.
- A blank is a rack tile `{ letter: '', blank: true, value: 0 }`; when placed it takes the assigned letter, which is what the dictionary and the board see. It scores 0 everywhere, also later.
- Board tiles, bag and racks are `Tile`s; saved state is `serialize` / `deserialize` v1 (`SCRABBLE_LIKE_PACK_VERSION`); bump it when the shape changes.
- Randomness only through `env.random`; `setup.seed` is applied by the UI before `createState` (as in Lexcraft).
- Its rules are never presented as Lexcraft rules. Q3 to Q8 are Locked; a change to a number or rule needs Keios's say-so and updates `DESIGN.md` in the same change. A test pins that Lexcraft scores stay count-based.

## Work Guidance

- Add a language by adding a table in `tables.ts` (and `core/tiles` + `DEMO_LANGUAGES` per `src/core/AGENTS.md`); document the value rule in `DESIGN.md`.
- Add a setting to `ScrabbleLikeConfig` with a default that keeps today's behavior and a `parseScrabbleLikeConfig` check.

## Verification

- `bun test src/core/packs/scrabble-like` and `bun run typecheck`; `src/core/__tests__/pack-contract.test.ts` and `packs-regression.test.ts` run it with every other pack.

## Child DOX Index

No child docs.
