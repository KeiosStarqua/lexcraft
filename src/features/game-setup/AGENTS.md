# src/features/game-setup

## Purpose

The `/new-game` page: a mode picker and setup form driven by the rule pack registry, producing a `/play` link.

## Ownership

- `new-game-page.tsx` — the form (mode, players, languages, board). Reads `PackCapabilities` through `getRulePack` / `listRulePacks`; holds no list of modes and no rules.
- `setup-schema.ts` — zod schema of the form values (valid per the mode's capabilities), `applyMode`, `defaultPresetId`, `defaultSetupValues`. Pure.
- `play-search.ts` — `buildPlaySearch`: form values to `/play` search params. Pure.
- `search-schema.ts` — `newGameSearchSchema` (`mode`, `puzzle`, `board`).
- `radio-cards.tsx` — native-radio card list used for the mode and preset choices.
- `languages-query.ts`, `index.ts` — language list query, public surface.
- `*.test.ts` — schema, search and link-builder tests.

## Local Contracts

- The mode comes from the URL (`?mode=`, default `lexcraft`); changing it replaces the URL and moves the form via `applyMode`.
- Lexcraft links omit `mode` so they match the ones made before modes existed. A preset id travels as `puzzle`.
- A `preset-only` mode never sends `board`, `width`, `height`; a `puzzle-defined` language mode never sends `languages`.
- Controls are at least 44px and keyboard reachable; icons are Phosphor.

## Work Guidance

- New mode-specific behavior must come from `PackCapabilities`, not from a pack id check.

## Verification

- `bun test src/features/game-setup`, `bun run typecheck`, `bun run build`.

## Child DOX Index

None.
