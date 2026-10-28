# src/core/packs

## Purpose

Rule packs: each game is a `RulePack` on the shared session schema (`../schema`). Lexcraft is pack #1 with its behavior frozen; Crossword and Scrabble-like are packs from units B and C. Plan: `docs/plans/2026-10-27-multi-mode-rule-packs.md`; rules live in `DESIGN.md` ("Modes and rule packs").

## Ownership

- `types.ts` — `RulePack`, `PackCapabilities`, `DictionaryNeeds`, `MoveCheck` / `MoveOutcome`, `HasPackEnv`, `AnyRulePack`
- `registry.ts` — `getRulePack`, `listRulePacks`, `toSessionSnapshot` / `fromSessionSnapshot`; pre-imports all three packs so units B and C never edit it
- `shared/` — placement geometry for rack-and-board packs (`analyzeGeometry`, `findFormedWords`, `Placement`, `WordCell`, injectable `WordScorer`) and `createStubPack`
- `lexcraft/` — the Lexcraft pack: `pack.ts` (`lexcraftPack`, `toGameState` / `fromGameState` / `sessionFromGame`), plus the engine moved from `core/game` (`state.ts`, `actions.ts`, `place.ts`, `score.ts`, `setup.ts`)
- `crossword/`, `scrabble-like/` — stubs; each has its own `AGENTS.md`
- `index.ts` — public surface, re-exported by `src/core/index.ts`

## Local Contracts

- `types.ts`, `registry.ts` and `shared/**` are frozen after unit A for units B, C and D; changes go through the conductor, one at a time.
- Every pack state carries its injected `PackEnv` (`HasPackEnv`) so `applyMove(state, move)` needs no extra argument; `serialize` drops it and `deserialize(json, env)` puts it back.
- The Lexcraft pack is a thin wrapper over the engine functions (`placeMove`, `exchangeTiles`, `passTurn`); the golden test in `__tests__/lexcraft-pack.test.ts` pins its output to the pre-refactor engine. Change a Lexcraft rule only with `DESIGN.md` in the same change and Keios's approval.
- Lexcraft has no letter values, blanks or bonuses. Another pack's tables, values and bonuses live in that pack's folder, never in `shared/` or `lexcraft/`.
- A pack's saved state is a pack-owned JSON shape under `serialize`; bump `RulePack.version` when it changes and keep `deserialize` rejecting (not throwing on) data it does not understand.

## Work Guidance

- To add a pack: add its id to `PACK_IDS` (append only), create its folder with `index.ts` exporting `<name>Pack`, register it in `registry.ts`, add its UI under `features/play/packs/<id>/`, and add its `DESIGN.md` section.
- Share new placement logic through `shared/geometry.ts` with a scorer instead of copying `lexcraft/place.ts`.

## Verification

- `bun test src/core` and `bun run typecheck`.

## Child DOX Index

- `crossword/AGENTS.md` — Crossword pack (unit B; stub today)
- `scrabble-like/AGENTS.md` — Scrabble-like pack (unit C): tables, scoring, config, premium preset
