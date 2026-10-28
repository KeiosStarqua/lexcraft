# Multi-mode plan: one shared schema, pluggable rule packs

Status: **done** (units A–E on `main`, closeout below). Questions Q1–Q9 are Locked in `DESIGN.md` (Keios, 2026-10-28), to the shipped defaults.
Date: 2026-10-27. Owner: Keios. Baseline: `main` at `909ae78`.

## 1. Decision and goals

Keios decided:

- One shared board/game schema.
- Pluggable **rule packs**: the same schema becomes many games.
- Build **Crossword** and **Scrabble-like** in parallel. Keep the existing **Lexcraft** pack unchanged in behavior.
- Lexcraft is not Scrabble. "Scrabble-like" is an internal pack name only; it never becomes Lexcraft branding and its rules are never presented as Lexcraft rules.

Goals:

- Today `src/core/game` is one hard-coded game (`GameState` has `racks`, `bag`, `passStreak`; `placeMove` scores by the Lexcraft formula). Move that behind a `RulePack` interface so Lexcraft is pack #1.
- Add two packs without forking the board, editor, camera, PWA shell, dictionary loading, or deploy.
- Keep existing share links and saved boards working (Board JSON v1, share payload v1, `/play?...&board=`).

Non-goals: see section 9.

## 2. Baseline facts this plan relies on

Verified by reading the repo on 2026-10-27:

- Core is plain TS. `GameState` = `board`, `letters`, `bag`, `racks`, `languages`, `players`, `currentPlayerIndex`, `status`, `passStreak`, `winners`, `env` (`src/core/game/state.ts`).
- Actions `placeMove` / `exchangeTiles` / `passTurn` return `{ ok, state | error }`, never throw on illegal moves (`src/core/game/actions.ts`).
- Placement geometry and validation live in `analyzePlacement` (`src/core/game/place.ts`); scoring in `scoreWord` (`score.ts`) is count-based (no letter values).
- Cell types are data (`CellTypeRegistry`): effects `letter-multiplier`, `word-multiplier`, `blocked`, `start`; locked catalog of 7 ids. The share payload indexes that catalog in order, so the catalog is append-only and v1 payloads have a 3-bit cell width.
- Board JSON v1 = `{ version: 1, width, height, cells }`.
- UI: `features/play/session.ts` is a pure reducer over the engine state plus staging (selected rack slots, pending tiles, hand-off). The Phaser board takes a `BoardView` (static cells, marks) and `BoardTiles` (letters, pending) and reports `onCellTap`.
- `/play` search params: `names`, `languages`, `width`, `height`, `board`. `/new-game` takes `board`.
- `DESIGN.md` currently lists "Scrabble clones or Scrabble rules" as out of scope for the demo, and `src/core/AGENTS.md` says "Do not add Scrabble tile values, bag counts, or premium-square scoring". Both must be re-scoped by Unit A (section 8, A5). They remain true **for the Lexcraft pack**.

## 3. Shared schema

All schema types live in `src/core/schema/` (new) and are plain TS. Existing `Board`, `CellTypeId`, `Letter`, `Dictionary` are reused, not replaced.

### 3.1 Board cells

Unchanged: `Board { width, height, cells: CellTypeId[] }`, row-major, 5–25 per side, ids from the registry.

- **No new catalog ids and no catalog reordering.** Crossword black cells are `blocked`. Scrabble-like premium cells are `letter-2`, `letter-3`, `word-2`, `word-3`. Therefore share payload v1 stays valid for those boards.
- A pack decides what a board needs (`validateSetup`): Lexcraft and Scrabble-like need a `start` cell; Crossword does not.

### 3.2 Tiles and letters

```ts
type Letter = string                       // existing: one NFC uppercase letter (A, Ă, Đ ...)
interface Tile {
  letter: Letter                           // face letter; for a blank, the letter it was assigned
  blank?: boolean                          // Scrabble-like only; Lexcraft/Crossword never set it
  value?: number                           // per-letter points; Lexcraft/Crossword leave undefined
}
```

- The Lexcraft pack keeps its rule: **no per-letter values**. `value` and `blank` exist in the schema because the schema is shared, but only the Scrabble-like pack sets them.
- Board letters in saved state are `(Tile | null)[]` row-major, same indexing as `board.cells`. Lexcraft state may keep `Letter[]` internally and map at the serialization boundary; Unit A decides (A3) as long as the serialized shape below holds.
- Rack/bag are pack state, not schema. Packs without them (Crossword) omit them.

### 3.3 Players

```ts
interface PlayerSpec { name: string }     // existing PlayerSetup
interface PlayerRange { min: number; max: number }   // declared per pack
```

- Lexcraft and Scrabble-like: 1–4 local players (unchanged).
- Crossword: **solo only (1 player)** in this plan; see open question Q1.

### 3.4 Session setup and state envelope

```ts
type PackId = 'lexcraft' | 'crossword' | 'scrabble-like'   // string union, extended by registering a pack

interface SessionSetup {
  pack: PackId
  players: PlayerSpec[]
  languages: LanguageCode[]        // dictionary / alphabet languages
  board: Board
  config: unknown                  // validated by the pack (RulePack.parseConfig)
  data?: unknown                   // pack-owned payload, e.g. crossword puzzle (grid solution + clues)
  seed?: number                    // optional RNG seed so a session can be replayed / restored
}

interface SessionEnvelope<S> {     // what a pack returns from createState and takes in applyMove
  setup: SessionSetup
  players: { id: number; name: string; score: number }[]
  currentPlayerIndex: number
  status: 'in-progress' | 'finished'
  winners: number[]                // empty until finished
  turn: number                     // monotonically increasing move counter
  pack: S                          // pack-specific state (racks/bag/passStreak, or entries/checks)
}
```

The envelope is what the UI and generic code read (scores, current player, status, winners). Everything else is behind `pack`.

### 3.5 JSON save/share

Three formats. All parsers return `{ ok: true, value } | { ok: false, error }`, never throw on user input.

1. **Board file v2** (editor export and share between devices):

   ```json
   { "version": 2, "pack": "lexcraft", "width": 15, "height": 15, "cells": ["plain", "..."],
     "config": {}, "data": null }
   ```

   - `parseBoard` accepts v1 (treated as `pack: "lexcraft"`, `config: {}`) and v2. `serializeBoard` keeps writing v1 for `pack: "lexcraft"` with default config so existing files and the editor round-trip are byte-identical; it writes v2 only when pack ≠ lexcraft or config/data is non-default.
   - Unknown pack ids, unknown versions, bad sizes, wrong lengths, unknown cell ids are rejected.
2. **Share link**: `/editor#board=<payload>` and `?board=<payload>` stay payload v1 (lexcraft cells only). Add payload **v2** = v1 bytes with a leading `pack` byte (index into a fixed pack-id order, append-only). Only needed for non-lexcraft boards; v1 payloads keep decoding. Crossword puzzles are not link-shared (clues make them too large); they are shared as files or picked from built-in samples (`?puzzle=<id>`).
3. **Session snapshot v1** (resume / debug / replay):

   ```json
   { "format": "lexcraft.session", "version": 1, "pack": "scrabble-like",
     "setup": { "...": "SessionSetup" }, "state": { "...": "pack serialize()" } }
   ```

   - `RulePack.serialize(state)` / `deserialize(json)` are required and covered by round-trip tests.
   - The schema and round-trip are in scope; a "resume saved game" UI is **not** (listed as out of scope, section 9).

## 4. RulePack interface

Lives in `src/core/packs/types.ts`. Core stays UI-free: UI hooks are split into pure **capabilities** (data, in core) and **React bindings** (in `features/play`, section 4.2).

### 4.1 Core contract

```ts
interface RulePack<Config, PackState, Move> {
  readonly id: PackId
  readonly version: number                       // bumped when saved-state shape changes
  readonly capabilities: PackCapabilities

  // setup
  defaultConfig(): Config
  parseConfig(input: unknown): Result<Config>
  validateSetup(setup: SessionSetup, config: Config): string[]   // human-readable problems; [] = playable
  dictionaryNeeds(config: Config, setup: SessionSetup): DictionaryNeeds

  // lifecycle
  createState(setup: SessionSetup, env: PackEnv): SessionEnvelope<PackState>

  // turn flow + rules
  validateMove(s: SessionEnvelope<PackState>, move: Move): MoveCheck    // pure, no state change
  applyMove(s: SessionEnvelope<PackState>, move: Move): MoveOutcome<PackState>
  scoreMove(s: SessionEnvelope<PackState>, move: Move): ScoreBreakdown | null  // preview for UI; null if not scored
  legalMoveKinds(s: SessionEnvelope<PackState>): MoveKind[]      // drives which buttons the UI shows
  turnFlow: 'sequential' | 'free'                // 'free' = no per-player turns (Crossword)
  isFinished(s: SessionEnvelope<PackState>): boolean             // end-of-game check; applyMove sets status/winners with it

  // persistence
  serialize(s: SessionEnvelope<PackState>): unknown
  deserialize(json: unknown, env: PackEnv): Result<SessionEnvelope<PackState>>
}

interface PackEnv { dictionary: Dictionary; cellTypes: CellTypeRegistry; random: Random }

type MoveCheck = { ok: true } | { ok: false; error: { code: string; message: string; words?: string[] } }
type MoveOutcome<S> =
  | { ok: true; state: SessionEnvelope<S>; events: MoveEvent[]; score: number }
  | { ok: false; error: { code: string; message: string; words?: string[] } }
```

Rules of the contract (every pack, enforced by the contract test harness in Unit E):

- Pure and immutable: `applyMove` never mutates its input; illegal moves return `{ ok: false }` and never throw. `createState` may throw on an invalid setup, same as `createGame` today.
- Randomness only through `env.random`.
- Word validity only through the injected `Dictionary`; cell behavior only through the injected `CellTypeRegistry`.
- `serialize` → `deserialize` returns a state deep-equal to the original.
- `MoveEvent` is a small closed set (`placed`, `scored`, `exchanged`, `passed`, `letter-set`, `checked`, `finished`) used by UI messages and animation; packs may not invent events without extending the union in schema (Unit A owns the union).

### 4.2 Capabilities (data in core)

```ts
interface PackCapabilities {
  label: string                       // UI name; "Lexcraft", "Crossword", and the Scrabble-like label per Q3
  summary: string                     // one-line description for the mode picker
  players: PlayerRange
  languages: 'player-chosen' | 'puzzle-defined'
  board: 'editable' | 'preset-only'   // Crossword: a puzzle defines the board
  boardPresets: { id: string; label: string }[]  // Crossword: built-in sample puzzles; Scrabble-like: its premium layout(s)
  features: {
    rack: boolean; bag: boolean; exchange: boolean; pass: boolean
    clues: boolean; check: boolean; reveal: boolean
    letterValues: boolean; blanks: boolean
    handoffScreen: boolean            // true when racks are secret (pass-and-play)
  }
}
```

`DictionaryNeeds`: `{ mode: 'none' } | { mode: 'validate-words' }` plus the language list the alphabet/keyboard needs. Lexcraft and Scrabble-like: `validate-words`. Crossword: `none` (letters are checked against the puzzle solution, not a dictionary), languages come from the puzzle.

### 4.3 UI hooks (React bindings, `features/play`)

`features/play/pack-ui.ts` defines:

```ts
interface PackUi<PackState> {
  Hud: Component<{ session }>                       // scores / clue bar / checks
  Controls: Component<{ session; dispatch }>        // rack + play/exchange/pass, or keyboard + check/reveal
  boardView(session): BoardView                     // static cells, number labels, highlights (data to Phaser)
  boardTiles(session): BoardTiles                   // letters, pending tiles, value subscripts, wrong marks
  onCellTap(session, x, y): PlayAction | null       // tap routing
  reducer: (session, action) => session             // pure; wraps pack.applyMove, holds staging only
  messages(events): string                          // lastMove / error text
  Handoff?: Component                               // secret-rack hand-off screen, if capabilities.features.handoffScreen
}
```

`features/play/pack-ui-registry.ts` maps `PackId` → lazy import of `./packs/<id>/index.ts`. Unit A pre-wires all three entries (the two non-Lexcraft ones point at stubs) so Units B and C never edit the registry.

## 5. Packs

### 5.1 `lexcraft` (existing, behavior frozen)

- Source: current `src/core/game/*`, moved to `src/core/packs/lexcraft/`. Behavior and `DESIGN.md` rules are unchanged: 7-tile racks, shared bag, place/exchange/pass, count-based score with cell multipliers, start cell, dictionary OR across selected languages, game end rules.
- `src/core/game/index.ts` stays as a **thin re-export shim** (`createGame`, `placeMove`, `exchangeTiles`, `passTurn`, `GameState` as before) until Unit A's migration of `features/play` is verified, then is kept for the existing tests. The existing `src/core/__tests__/game.test.ts` must pass **unmodified** (this is the behavior-freeze check).
- Config: `{}` (nothing configurable yet).
- UI: current play UI moved to `features/play/packs/lexcraft/` (rack panel, HUD, turn screens, placement staging).

### 5.2 `crossword`

A solve-the-puzzle mode on the shared board. Uses `Board` cells (`blocked` = black, `plain` = white) and a puzzle payload in `SessionSetup.data`.

Puzzle data (Crossword puzzle v1, in `data`):

```json
{ "title": "Mini 1", "language": "en", "author": "Lexcraft",
  "solution": "CAT.DOG..",          // row-major string, one char per cell, '.' for a black cell (illustrative)
  "clues": { "across": { "1": "Pet that purrs" }, "down": { "1": "Taxi, for short" } } }
```

- `solution` length equals `width * height`; its `.` positions must equal the board's `blocked` cells exactly (validated in `validateSetup`).
- **Numbering is derived, not stored**: scan row-major; a non-black cell gets the next number if it starts an across entry (no white cell to its left, white cell to its right) or a down entry (no white cell above, white cell below). Entries are at least 2 letters. This is the standard crossword convention. Every derived entry must have a clue; every clue must match an entry (validated).
- Alphabet: letters of the puzzle `language` (en or vi; vi solutions are toneless letters, same as tiles).

State (`PackState`): `entries: (Letter | null)[]` (player letters, row-major), `marks: ('ok' | 'wrong' | null)[]`, `revealed: boolean[]`, `checksUsed: number`, `selected: { x, y, dir: 'across' | 'down' } | null` is UI-only and lives in the session reducer, not in pack state.

Moves:

| Move | Effect |
| --- | --- |
| `set-letter {x, y, letter \| null}` | Write or clear a letter in a white cell. Cannot write a revealed cell. Rejects black cells and letters outside the puzzle alphabet. Clears that cell's mark. |
| `check {scope: 'cell' \| 'entry' \| 'grid', x?, y?, dir?}` | Marks each filled cell in scope `ok` or `wrong` against `solution`. Empty cells are left unmarked. Increments `checksUsed`. |
| `reveal {scope: 'cell' \| 'entry'}` | Fills from `solution`, marks `revealed`. Included only if Q2 = yes. |

Turn flow: `turnFlow: 'free'`, one player, no turns, no pass, no bag, no rack. Scoring: none. The result summary shows `checksUsed` and `revealed` count. Finish: every white cell equals the solution (`status: 'finished'`, `winners: [0]`).

Dictionary: none. Samples: 2–3 hand-written small puzzles shipped in `packs/crossword/samples/` (one 5×5 en at minimum; a vi sample only if the author can verify the answers are valid toneless syllables from `public/dictionaries/vi.txt`). They are the `boardPresets`. A puzzle file can also be opened from JSON (Board file v2 with `pack: "crossword"` and `data`).

UI: number labels in cell corners, black cells, selected-entry highlight, clue bar (current clue, prev/next clue), across/down toggle by tapping the selected cell again, on-screen letter keyboard for the puzzle alphabet plus physical keyboard (letters, arrows, backspace, tab), buttons Check cell / entry / grid (and Reveal per Q2), a clue list (sheet on mobile, side panel on desktop), a solved screen.

### 5.3 `scrabble-like`

Internal pack name. It is a rack-and-premium word game on the shared board. It differs from Lexcraft where Lexcraft deliberately does not follow the genre: letter values, blanks, a full-rack bonus, and an end-of-game rack adjustment. All numbers below are **pack config with proposed defaults** and need Keios's yes (Q4–Q8) before Unit C merges; Unit C records them in its own `DESIGN.md` section.

Shared with Lexcraft (reuse the extracted placement geometry): contiguous straight line, gaps filled by existing letters, all formed words 2+ letters valid in the dictionary, first play covers a `start` cell, later plays connect, no overwriting, blocked cells.

Differences (proposed defaults, all in `ScrabbleLikeConfig`):

| Area | Proposed default |
| --- | --- |
| Tiles | Pack-owned table per language: distribution and per-letter values in `packs/scrabble-like/tables.ts`. en: a classic-style 100-tile table with 2 blanks. vi: derived from the existing vi frequency table with values assigned by a documented rule (rarer letter = higher value) and 2 blanks. Q4 decides whether the en table follows the well-known classic distribution or an original one. |
| Blanks | A blank scores 0 and is assigned a letter when placed; the assigned letter is the face letter for word checking. `Tile.blank = true`. |
| Rack / bag | 7 tiles, refill after play (as Lexcraft). |
| Premium cells | Reuse `letter-2`, `letter-3`, `word-2`, `word-3` with the same "only newly placed tiles trigger their cell" rule. |
| Score of a word | `Σ(tile value × letter factor of new tiles) × Π(word factors of new tiles)`; existing tiles count face value only. Sum over the main word and every cross word (a new tile belongs to each word it is in, as in Lexcraft). |
| Full-rack bonus ("bingo-ish") | `+50` when a single play uses all 7 rack tiles (`fullRackBonus`, config; `0` disables). |
| Exchange | Allowed only when the bag has at least 7 tiles (`exchangeMinBag`, config). Differs from Lexcraft (any bag size ≥ swap count). |
| Pass / end | Game ends when a player empties their rack with an empty bag, or after `maxScorelessTurns` consecutive passes/exchanges by all players in a row (default: every player passes once in a row, same as Lexcraft; Q7). |
| End adjustment | When the game ends by an empty rack: each other player loses the value of their remaining tiles and the player who went out gains their sum. Not applied when the game ends by passes (each player just loses own remaining value). `endAdjustment: 'standard' \| 'none'`. |
| Default board | A 15×15 preset with `start` in the centre and symmetric premium cells. Authored for this pack (original layout, not a copy of a commercial board), exposed as a `boardPresets` entry; custom boards from the editor also work. |
| Players | 1–4 local, hand-off screen (secret racks), same as Lexcraft. |
| Challenges / timers | None. Words are validated at play time by the dictionary. |

Dictionary: `validate-words`, same union of selected languages (`loadGameDictionary`).

UI: reuses the Lexcraft rack/placement components via shared UI extracted in A. Adds tile value subscripts on rack and board, a blank-assignment picker, a score-preview chip (`scoreMove`), a "full rack bonus" toast, and an end screen with the rack adjustments itemized.

Naming: the UI never says "Scrabble". The mode label is a neutral name (Q3). `DESIGN.md` states the pack is genre-inspired, not part of the Lexcraft brand, and Lexcraft remains not Scrabble.

## 6. Open questions (decide before B/C merge; defaults apply if unanswered)

Per `AGENTS.md`, a rule not defined in `DESIGN.md` is undecided. These are the undecided ones introduced here. Each owning unit writes the answer into its `DESIGN.md` section as **Proposed** and flips it to **Locked** only after Keios approves.

| # | Question | Proposed default | Owner |
| --- | --- | --- | --- |
| Q1 | Crossword players | Solo only. Pass-and-play/co-op crossword is deferred. | B |
| Q2 | Crossword `reveal` | Included (cell and entry), counted in the result summary. | B |
| Q3 | UI label for the scrabble-like pack | "Word Rack" (id stays `scrabble-like`). | C |
| Q4 | en tile table / values | Classic-style 100 tiles with 2 blanks and classic-style values, stored as pack data. | C |
| Q5 | `fullRackBonus` | 50 | C |
| Q6 | `exchangeMinBag` | 7 | C |
| Q7 | Scoreless-turn end | Everyone passes once in a row (as Lexcraft). | C |
| Q8 | End adjustment | `standard` as in the table above. | C |
| Q9 | Crossword authoring in the editor | Not in this plan; puzzles are hand-authored JSON. | B |

## 7. Work breakdown: serial vs parallel

```
        A  (serial, first)
        |
  +-----+------+------+
  B     C      D          (parallel; disjoint file ownership)
  +-----+------+------+
        |
        E  (serial, last)
```

Why A is serial: B, C, D all import the schema, the `RulePack` types, the registry and the renderer extension points. Building those concurrently would race on exactly the files everyone depends on.

### 7.1 Isolation protocol (applies to every unit)

- Each unit works in its own git worktree and branch: `plan/multi-mode/<unit>` (see the `ce-worktree` skill). A conductor merges to `main` in the order A → (B, C, D in any order) → E, running `bun run typecheck && bun test` after each merge.
- A unit edits **only** the paths it owns (section 7.2). A needed change outside them is sent to the conductor as a request; it is never done in place.
- After A merges, these are **frozen** for B, C, D: `src/core/schema/**`, `src/core/packs/types.ts`, `src/core/packs/registry.ts`, `src/core/packs/shared/**`, `src/features/play/pack-ui.ts`, `src/features/play/pack-ui-registry.ts`, `src/shared/board/**`. Changes go through one conductor-scheduled fix at a time.
- Generated file `src/routeTree.gen.ts` is touched only by D (and A if a route is added there). No unit hand-edits it.
- `package.json` / `bun.lock`: no new dependencies are planned. If one is needed, the conductor adds it, not a unit.
- Each unit creates or updates the `AGENTS.md` of the folders it owns (DOX). Unit A creates the pack folder `AGENTS.md` files so the parent indexes are written once.
- Commit per unit with a message of the form `feat(<area>): ...`; no push unless Keios asks (no remote is configured today).

### 7.2 File ownership

| Path | Owner | Notes |
| --- | --- | --- |
| `src/core/schema/**` | A | Types, `Tile`, `SessionSetup`, `SessionEnvelope`, `MoveEvent`, snapshot v1, board file v2 parse/serialize, share payload v2. |
| `src/core/board/**` | A | Extend `parseBoard`/`serializeBoard`/`board-share` for v2; v1 output unchanged. |
| `src/core/packs/types.ts`, `registry.ts`, `index.ts` | A | Registry pre-imports all three packs. |
| `src/core/packs/shared/**` | A | Extracted placement geometry (`findFormedWords`, line/gap/connect checks) with injectable scorer. |
| `src/core/packs/lexcraft/**` | A | Moved from `core/game`. |
| `src/core/game/**` | A | Shim re-exports; existing tests keep importing it. |
| `src/core/index.ts` | A | Exports schema + packs. |
| `src/core/packs/crossword/**` | B (A creates stub + `AGENTS.md`) | Pack, puzzle parsing/numbering, samples, tests in `__tests__/`. |
| `src/core/packs/scrabble-like/**` | C (A creates stub + `AGENTS.md`) | Pack, tables, scoring, tests in `__tests__/`. |
| `src/features/play/*.ts(x)` (shell: `play-page`, `play-game`, `play-error`, `search-schema`, `pack-ui*.ts`, `shared-ui/`) | A | Generalized to be pack-driven; rack/turn/HUD pieces extracted to `shared-ui/` (importable by C, not editable by it). |
| `src/features/play/packs/lexcraft/**` | A | |
| `src/features/play/packs/crossword/**` | B | UI, keyboard, clue bar, reducer, `session.test.ts`. |
| `src/features/play/packs/scrabble-like/**` | C | UI, blank picker, score chip, reducer, tests. |
| `src/shared/board/**` (Phaser board) | A | One-time extension points: `BoardView.labels` (corner numbers), `BoardView.highlights` (tinted cell sets), `BoardTiles.values` (value subscripts), `BoardTiles.marks` (ok/wrong overlays), cell-select input mode. No-ops when absent. |
| `src/features/game-setup/**`, `src/features/home/**`, `src/routes/new-game.tsx`, `src/routes/index.tsx`, `src/routeTree.gen.ts` | D | Mode picker and New Game wiring. |
| `src/routes/play.tsx` | A | Adds `mode`/`puzzle` to `loaderDeps`; D does not touch it. |
| `src/features/board-editor/**` | none (frozen) | Editor stays Lexcraft/Scrabble-like cell painting; only its "Play this board" link may gain `mode` through D's New Game params, via D editing the link target in `new-game` only. If the editor itself must change, it becomes a conductor request. |
| `src/core/__tests__/pack-contract.test.ts`, `src/core/__tests__/packs-*.test.ts`, `docs/plans/**` status notes, `README.md` status line, `./deploy.sh` run | E | Cross-pack tests and release. |
| `DESIGN.md` | A restructures; sections by owner | A creates headings `## Modes and rule packs`, `### Pack: Lexcraft`, `### Pack: Crossword`, `### Pack: Scrabble-like`, `### Mode picker`, each with an owner note. B edits only the Crossword section, C only the Scrabble-like section, D only the Mode picker section, E only a final checklist line. Separate headings keep merges conflict-free. |
| Root `AGENTS.md`, `src/AGENTS.md`, `src/core/AGENTS.md` | A | Re-scope the "no Scrabble values" contract to the Lexcraft pack; document registry, packs, `PackUi`. B/C/D report needed doc changes to A's text through the conductor (they own only their own folder docs). |

URL contract introduced by A (so B, C, D can build and test before D lands):

- `/play?mode=<lexcraft|crossword|scrabble-like>` — `mode` defaults to `lexcraft`, so every existing link keeps working.
- `/play?mode=crossword&puzzle=<sample-id>` — built-in sample.
- `/play?mode=scrabble-like&names=...&languages=...&width=...&height=...&board=...` — same params as today.
- `/new-game?mode=<id>` — preselects the mode (D implements the page behavior).

## 8. Units, scope, acceptance criteria

### Unit A — shared schema + refactor (serial, first)

Scope:

- A1. Schema types and board file v2 / share payload v2 / session snapshot v1 (section 3).
- A2. `RulePack` types, registry, capabilities (section 4). Registry registers `lexcraft`, `crossword`, `scrabble-like`; the latter two are stubs that fail `validateSetup` with "not implemented".
- A3. Move `core/game` into `packs/lexcraft` behind `RulePack`; extract placement geometry to `packs/shared` with an injectable scorer; keep `core/game` shim.
- A4. Make `features/play` pack-driven (`PackUi`, `pack-ui-registry`, generic reducer shell, `shared-ui/`), move current Lexcraft UI to `packs/lexcraft/`. Add `mode`/`puzzle` search params with default `lexcraft`.
- A5. Renderer extension points in `shared/board` (labels, highlights, value subscripts, marks, cell-select input mode).
- A6. DOX/DESIGN pass: re-scope Scrabble wording, create section headings and pack-folder `AGENTS.md` files.

Acceptance:

- `bun run typecheck`, `bun test`, `bun run build` pass.
- `src/core/__tests__/game.test.ts`, `board.test.ts`, `board-edit.test.ts`, `dictionary.test.ts` and `features/play/session.test.ts` pass **without edits to their assertions** (imports may change only if a file moved).
- New tests: board file v1 → parse → serialize is byte-identical; v2 round-trip; share payload v1 decodes unchanged and v2 round-trips; session snapshot round-trip for the Lexcraft pack; unknown pack id rejected.
- A seeded Lexcraft game played through `RulePack.applyMove` produces the same states and scores as the same moves through the old `placeMove`/`exchangeTiles`/`passTurn` (golden comparison test).
- Live check (Lexcraft regression): existing `/play` links with and without `board=` play exactly as before. Then `./deploy.sh -y` after merge (root Deploy rule) because the PWA shell changed.

### Unit B — Crossword pack + UI (parallel)

Scope: section 5.2, pack in `core/packs/crossword`, UI in `features/play/packs/crossword`, samples, `DESIGN.md` Crossword section (Q1, Q2, Q9 recorded as Proposed).

Acceptance:

- Puzzle validation tests: solution/black-cell mismatch, missing clue, extra clue, wrong length, bad alphabet each return a clear error; valid samples pass.
- Numbering tests: a known grid yields the expected across/down numbers (including a cell that starts both, and 1-letter runs getting no number).
- Move tests: `set-letter` on black/revealed cells rejected; `check` marks only filled cells; `check` increments `checksUsed`; completing the grid sets `finished`; a finished puzzle accepts no further moves.
- Serialize/deserialize round-trip; applying the same move list twice from the same setup gives equal states.
- `bun run typecheck`, `bun test`, `bun run build` pass.
- Live UI/gameplay test (see 8.1) passes on `/play?mode=crossword&puzzle=<sample>` at mobile and desktop sizes.

### Unit C — Scrabble-like pack + UI (parallel)

Scope: section 5.3, pack in `core/packs/scrabble-like`, UI in `features/play/packs/scrabble-like`, tables, preset premium board, `DESIGN.md` Scrabble-like section (Q3–Q8 recorded as Proposed).

Acceptance:

- Score tests with hand-computed expectations: letter factor on value, word factor on the whole word, new tiles only, cross-word multiplier reuse, blank = 0, multi-word play sums, full-rack bonus applied only when all 7 are used, `fullRackBonus: 0` disables.
- Rule tests: exchange refused when bag < `exchangeMinBag`; end adjustment (`standard` and `none`); end by empty rack + empty bag; end by pass streak; blank letter is checked as its assigned letter by the dictionary.
- The pack does not change Lexcraft: a test asserts Lexcraft scores for the same board and move are still count-based.
- Tables: en distribution sums to the declared total; every letter has a value; vi table covers all 29 letters.
- Serialize/deserialize round-trip; seeded state is reproducible.
- `bun run typecheck`, `bun test`, `bun run build` pass.
- Live UI/gameplay test (see 8.1) passes on `/play?mode=scrabble-like&...` with 2 players (hand-off screen, secret racks).

### Unit D — Mode picker / New Game wiring (parallel)

Scope: Home entry points; New Game renders from `PackCapabilities` (mode selector, player range, language picker shown for `player-chosen`, board source: size picker / editor board / preset list); passes `mode`, `puzzle`, `board` to `/play`; editor "Play this board" still works (Lexcraft by default, mode selectable on New Game); `DESIGN.md` Mode picker section.

Acceptance:

- Mode selector lists packs from the registry (no hard-coded list in the page).
- Changing the mode updates player range (crossword: 1; others: 1–4), hides the language picker for crossword, swaps the board field for the preset list when `board: 'preset-only'`.
- `/new-game` with no `mode`, and with `?board=` from the editor, behave exactly as before (default mode `lexcraft`).
- `newGameSearchSchema` and `setup-schema` tests (add them) cover each mode's valid and invalid input.
- Controls are at least 44px, keyboard reachable, labelled (Apple HIG per root `AGENTS.md`); Phosphor icons only.
- `bun run typecheck`, `bun test`, `bun run build` pass. Live test (see 8.1) from Home to a running game for each mode.

D can be built and tested against A's stubs; its full end-to-end run for Crossword and Scrabble-like happens after B and C merge (done again in E).

### Unit E — tests + release (serial, last)

Scope:

- Contract harness `src/core/__tests__/pack-contract.test.ts`: runs the same checks against every pack in the registry: pure/immutable `applyMove` (deep-freeze input), illegal moves never throw, serialize round-trip, deterministic given `seed`, `validateSetup` returns `[]` for each pack's default setup and a message for a broken one.
- Cross-pack regression: v1 board file/link opens in the editor and plays as Lexcraft; v2 board file for each pack round-trips; session snapshots restore for all three packs.
- Full live walkthrough (8.1), including PWA offline check.
- `README.md` status line, `DESIGN.md` final checklist, DOX closeout across all touched folders.
- Deploy with `./deploy.sh -y`; verify the deployed site; report result.

Acceptance:

- `bun run typecheck`, `bun test`, `bun run build` all pass on merged `main`.
- Contract harness green for all three packs.
- Every item in 8.1 checked off with notes (device/browser, URL, pass/fail).
- `./deploy.sh -y` succeeds (or the failure and reason are reported); the live site serves all three modes.
- All Q1–Q9 answers are recorded in `DESIGN.md` as Locked (Keios, 2026-10-28).

### 8.1 Live UI / gameplay test notes

Run with `bun run dev` for deep links (`vite preview` does not rewrite `/play?...` or `/editor#board=...`; production nginx does). Use a browser tool (`ce-test-browser`) or manual runs at 390×844 (mobile) and 1280×800 (desktop). Record URL, result, and any console errors.

All modes:

- No console errors on load, play, and finish; no layout overflow at 390 px width; pan/zoom still works (drag, pinch/wheel, buttons, keyboard).
- Reload the same `/play?...` URL: setup restores (board, mode, players). A bad param shows the existing "Cannot start the game" error, not a blank page.
- `bun run build && bun run preview`: install prompt/manifest present; go offline (DevTools) and start each mode from `/`; word lists and samples load from the service worker cache.

Lexcraft (regression):

- 2 players on default board: place a 2-letter word covering the start cell, check score, hand-off screen hides the next rack, exchange, pass, end by all passing. Custom board from `/editor` plays as before.

Crossword:

- Open the sample puzzle: black cells render, numbers appear in the right cells, clue bar shows clue 1-Across.
- Tap a white cell: entry highlights; tap again: direction toggles; next/prev clue moves selection.
- Type with the on-screen keyboard and with a physical keyboard; backspace clears; arrows move; letters outside the alphabet rejected.
- Fill some cells wrong, press Check entry then Check grid: only filled cells are marked; wrong cells show a non-colour-only mark (icon or pattern), correct cells show ok; Check count increments.
- Reveal cell/entry (if Q2 = yes): letter fills, cell locked.
- Complete the grid correctly: solved screen appears with checks/reveals summary; input is locked.
- Open a puzzle JSON with a mismatched solution: clear error.

Scrabble-like:

- 2 players, default premium board: first play covers the centre; score matches a hand calculation including a letter premium and a word premium; the chip preview matches the committed score.
- Blank tile: pick a letter on placement; word is accepted/rejected by the assigned letter; blank scores 0.
- Play all 7 tiles in one move: bonus toast and +bonus in score.
- Exchange blocked with a small bag, allowed with a large bag.
- Play until the bag is empty and one rack empties (or pass out): end screen shows itemized rack adjustments and the winner(s).
- Hand-off screen hides racks between players.

Mode picker:

- Home → each mode → running game with correct defaults; back navigation returns to setup with choices kept; direct `/play` without `mode` is Lexcraft.

## 9. Out of scope

- Online multiplayer, accounts, matchmaking.
- AI opponents or AI variants (still planned for later; the pack interface is built so an AI can call `legalMoveKinds`/`validateMove`/`applyMove`, but none is built).
- Native mobile or desktop apps.
- Using "Scrabble" as Lexcraft branding, or presenting Scrabble-like rules as Lexcraft rules. Lexcraft remains not Scrabble.
- Resume-saved-game UI (the snapshot format and tests are in scope; a UI is not).
- Crossword puzzle authoring in the editor, crossword link-sharing, pass-and-play/co-op crossword (Q1, Q9).
- New cell catalog ids, reordering the catalog, or custom cell definitions in saved files.
- Additional languages beyond en and vi.
- New runtime dependencies.

## 10. Risks and mitigations

- **A becomes a bottleneck.** Mitigation: A is a behavior-preserving refactor with explicit acceptance (golden comparison); B/C/D start the moment A merges, and D can start against A's stubs.
- **Renderer contention.** Mitigation: all `shared/board` changes are done once, in A, as optional no-op fields.
- **Rule invention.** Mitigation: every undecided rule is a numbered question with a default; nothing is "Locked" without Keios.
- **Trademark/brand drift.** Mitigation: the UI label is neutral (Q3); `scrabble-like` appears only as an internal id and in docs.
- **Docs drift.** Mitigation: A owns the parent DOX; each unit owns its folder docs; E closes out with a DOX pass.
- **Merge races.** Mitigation: worktrees, disjoint ownership (7.2), pre-wired registries, one writer for `routeTree.gen.ts`.

## 11. DOX note

This file lives under `docs/plans/`. Unit A adds `docs/plans/` to the root `AGENTS.md` Child DOX Index when it starts (this commit intentionally changes only this file), and E marks the plan done or deletes stale parts at closeout.

## 12. Closeout (unit E, LEXC-20, 2026-10-28)

Done:

- Contract harness `src/core/__tests__/pack-contract.test.ts` (40 tests, all three packs): capabilities, `validateSetup`, purity with deep-frozen input, illegal and malformed moves never throw or change state, moves after the end are refused, serialize round trip (fresh, mid-game, finished), restored sessions play on identically, bad saved data is rejected, seed determinism. Building it found that a malformed move (`null`, a missing field) could throw; `core/packs/move-guard.ts` now makes every pack return `{ ok: false }`.
- Cross-pack regression `src/core/__tests__/packs-regression.test.ts` (16 tests): v1 board file / v1 link stay Lexcraft and byte-identical, v2 files and links round-trip per pack, snapshots restore per pack and wrong-pack snapshots are rejected.
- Entry numbers are drawn above the tiles (`shared/board/phaser/board-scene.ts` depth layers), so filled Crossword grids keep their numbers.
- Docs: stale stub wording removed; `src/AGENTS.md` indexes `features/game-setup`; `README.md`, `DESIGN.md` final checklist.

Not built (out of scope, as planned): resume-saved-game UI, crossword authoring and link sharing, co-op crossword.

### 12.1 Live walkthrough (8.1)

Chromium (playwright-core) against `bun run dev` for deep links; offline check against `bun run build` + `bun run preview`. Viewports 390x844 and 1280x800. Console errors: none on load, play or finish in any mode (the only errors are the expected ones from deliberately bad URLs).

| Area | Result | Notes |
| --- | --- | --- |
| All modes: no overflow at 390 px | pass | `scrollWidth - innerWidth = 0` in every mode and on the end screens |
| All modes: reload `/play?...` restores setup | pass | Lexcraft, Crossword, Word Rack |
| All modes: bad param | pass | `/play?mode=chess`, `?mode=crossword&puzzle=nope`, `?board=zzz` show "Cannot start the game" with a reason, never a blank page |
| All modes: pan/zoom | pass (buttons) | Zoom in/out/fit buttons present and 44 px; drag/pinch/wheel/keyboard are the unchanged camera controller (not re-driven by script) |
| PWA | pass | manifest (standalone, 3 icons), service worker controls the page after reload; offline, Home -> New game -> Start works for Lexcraft, Crossword and Word Rack (word lists and samples from the SW cache) |
| Lexcraft | pass | `/play?...&width=15&height=15`: a word over the start cell scored (5 and 6 points in two runs), hand-off screen "Pass the device to Bo", exchange, pass (two-tap confirm), game over when all pass. Editor board (3x word cell painted) -> New game -> `/play?...&board=` runs. v1 link opens in the editor as 5x5; `/play?board=<v1 without start>` says "no start cell" |
| Crossword | pass | `/play?mode=crossword&puzzle=mini-en-1`: black cells, numbers 1-5 in the right cells, clue bar "1 Across · 5 letters"; tap selects entry, second tap toggles to Down, next clue moves; physical keys and on-screen keyboard; Backspace clears; letters outside the alphabet are rejected with a message; Check word / Check puzzle each add one check and mark wrong cells (slash, not colour alone); Reveal letter locks the cell and counts; completing the grid shows "Solved!" with "Checks used: 2. Letters revealed: 1." Numbers stay visible on filled cells (screenshot) |
| Word Rack | pass | 2 players, Premium 15x15: first play RALPHS chip +16 = committed 16 = hand calculation (R1 A1 L1x2 P3 H4x2 S1 on plain/letter-2/start/letter-2); blank picker opens when a blank is placed, AWRONG with blank-for-A chip +11 = committed 11 (blank 0); hand-off screen hides racks; exchange allowed with a bag of 80; all pass -> end screen lists "N left on rack, -N" per player and the winner |
| Mode picker | pass | Home lists three modes; Home -> mode -> Start runs each; back from `/play` returns to `/new-game?mode=<id>`; Crossword setup has no player count or language picker and lists the samples; Word Rack shows languages and the Premium preset; `/play` without `mode` is Lexcraft |

Not exercised live (covered by unit tests in `packs/scrabble-like/__tests__`): the 7-tile bonus toast, exchange blocked with a bag under 7, play-out to an empty bag and rack-out adjustment. A mismatched-solution puzzle file is covered by `crossword/__tests__/puzzle.test.ts` and `packs-regression.test.ts`; there is no UI to open a puzzle file yet.

Observations for Keios: (1) New Game from Home for Lexcraft leaves `&mode=lexcraft` in the `/play` URL (harmless, the router fills the default); (2) a real two-phone run of the rooms path is still the open R6 item.

### 12.2 Open questions (Locked 2026-10-28)

Q1 Crossword solo only, Q2 reveal included, Q9 no authoring, Q3 label "Word Rack", Q4 tile tables and values, Q5 full-rack bonus 50, Q6 exchange needs 7 tiles in the bag, Q7 scoreless end (everyone passes once in a row; an exchange resets the count, as shipped), Q8 standard end adjustment. Keios locked all of Q1–Q9 on 2026-10-28 to these shipped defaults; `DESIGN.md` records each as Locked.

