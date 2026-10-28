# Lexcraft Design

Design for the Lexcraft **demo**. Decisions marked **Locked** are approved and must not be changed without Keios's approval. Anything marked **Open** is an implementation detail not yet decided; do not guess it, record the choice here when made.

## Concept

Lexcraft is a crossword-style board game. Players place words on a shared board so they interlock like a crossword. The board is customizable: size, layout, and special cells are configurable rather than fixed.

It is **not** Scrabble. The Lexcraft game does not use Scrabble's tile bag, letter values, or premium-square scoring. Any rule not listed here is undecided and must be specified here before being implemented.

The app is moving to several games on one shared board and session schema, each a pluggable **rule pack** (see "Modes and rule packs"). Everything in "Locked decisions (demo)" is the **Lexcraft pack**. Other packs follow their own sections and never change the Lexcraft rules.

## Goals

- A clear, fun crossword-style game on a configurable board.
- Board customization (including a real board editor) as a core feature.
- Playable on phones through the browser; installable and playable offline as a PWA.

## Locked decisions (demo)

### Board

- Default size is 15×15.
- Custom width × height is allowed: minimum 5×5, maximum 25×25.
- Pan and zoom are required: 2–3 finger gestures on mobile, mouse/wheel/keyboard equivalents on desktop.

### Special cells

- A full, configurable cell system, not a fixed set of hard-coded cell types.
- A board editor ships with the demo. It is complete enough to author, edit, and play custom boards; it is not a stub.
- Cell types are data in a registry. A cell type is a list of effects: `letter-multiplier` (factor), `word-multiplier` (factor), `blocked`, `start`. The editor may define more types beyond the default catalog.
- Default catalog:

| Id | Meaning |
| --- | --- |
| `plain` | Empty ordinary cell |
| `blocked` | Cannot hold a letter |
| `start` | Start cell; the first play must cover one |
| `letter-2` | Letter multiplier ×2 |
| `letter-3` | Letter multiplier ×3 |
| `word-2` | Word multiplier ×2 |
| `word-3` | Word multiplier ×3 |

- Default board: 15×15, every cell `plain` except the centre cell `(7, 7)`, which is `start`. For other sizes the start cell is `(floor(width/2), floor(height/2))`.
- A playable board has at least one `start` cell.

### Players

- 1–4 local players: solo or pass-and-play on one device.

### Dictionary

- Multi-language support. The demo ships **en** and **vi** (letters and dictionaries); other codes may be listed in the UI but are not playable.
- The player chooses the language(s) at game start.
- A word is valid if it appears in **any** of the game's selected language dictionaries (OR).
- Engine contract: `Dictionary { has(word: string): boolean }`, case-insensitive. `createGame` takes the dictionary as an injected option; `createStubDictionary()` (any alphabetic word of 2+ letters) is for tests and as the fallback when a word list fails to load; `createUnionDictionary` ORs several.
- Vietnamese tiles are the 29 toneless letters (A Ă Â B C D Đ E Ê G H I K L M N O Ô Ơ P Q R S T U Ư V X Y). Tone marks are not tiles, so the engine submits toneless words and a vi dictionary must match tone-insensitively (`stripTones` helps).
- Only **en** and **vi** have word lists. New Game offers only these two; a link with another language code fails with a clear error (`UnsupportedLanguageError`).

#### Word lists (Locked for the demo)

- Format: plain text, UTF-8, one word per line, `#` comment lines allowed. Committed in `public/dictionaries/` (`en.txt`, `vi.txt`, `NOTICE.txt`) so a fresh clone works offline; the app fetches them from `/dictionaries/<code>.txt` and the service worker precaches them. `bun run dictionaries` regenerates them (`scripts/fetch-dictionaries.ts`).
- **en** (`en.txt`, 194,152 words, 1.9 MB raw, about 0.5 MB gzipped): the Wordnik wordlist `wordlist-20210729.txt`, pinned at commit `46e6215d0f90356afe9c8ba4be347e7e98cb425c`, <https://github.com/wordnik/wordlist>, **MIT License**, Copyright (c) 2020 Wordnik. Trimmed to a–z words of 2–15 letters. Attribution and the license text are in `public/dictionaries/NOTICE.txt`.
- **vi** (`vi.txt`, 3,361 syllables, 18 KB raw, about 8 KB gzipped): no third-party data. Vietnamese is written one syllable per word and Lexcraft tiles are toneless, so a vi word is a toneless syllable. The list is generated from orthography rules (onset × rime, with c/k, g/gh, ng/ngh, gi, qu and y/i spelling rules) in `scripts/lib/vi-syllables.ts`. It was checked against the CC0 Mozilla Common Voice Vietnamese sentences (every native syllable accepted); that corpus is not included. Rule-based, so it may accept a few toneless syllables no word uses; it does not reject real ones. Multi-syllable vi words are not in the list: a vi play is one syllable per word.
- No GPL, CC-BY-SA or other copyleft/attribution-heavy source is used. The GPL-2.0 `duyet/vietnamese-wordlist` was rejected for that reason.
- Lookup normalization (one shared path, `src/core/dictionary/word-list.ts`, built on `normalizeWord` and `stripTones`):
  - **en**: input must be only A–Z/a–z (a Vietnamese `ĂN` is *not* folded to `AN` for the English list); uppercased.
  - **vi**: NFC, uppercased with the `vi` locale, tone marks stripped, letters only. Letter modifiers stay distinct (`Ă ≠ A`, `Đ ≠ D`).
  - The same function builds the index from the list and looks words up, so list and engine cannot drift.
- Loading: `loadGameDictionary(languages, source)` loads each language through a `WordListSource` (the app uses `fetch`; tests read the files), ORs them, and returns `{ dictionary, failed }`. A supported language whose list cannot be read falls back to the permissive stub, is listed in `failed`, and the play screen shows a notice. New Game loads the lists before navigating; `/play` loads them in its route loader (cached for the session).

### Letters and turns

- Letters have **no per-letter point values**.
- One shared **letter bag**, drawn by per-language frequency tables (below; in code: `src/core/tiles/letter-tables.ts`). With several languages selected, the tables are summed. The bag is shuffled at game start.
- Each player has a **rack of 7** letters. After a successful place, the rack is refilled from the bag to 7 (or until the bag is empty).
- A turn is exactly one of:
  - **place** letters on the board,
  - **exchange** one or more rack letters with the bag (needs at least as many letters in the bag as are swapped; new letters are drawn before the old ones go back),
  - **pass**.
- Place rules:
  - New letters form one contiguous straight line (one row or one column); existing board letters may fill gaps in the line.
  - Every newly formed word (the main word plus any cross words, length 2+) must be valid in the game's dictionary (OR across languages). A play that forms no word of 2+ letters is illegal.
  - The first play must cover a `start` cell. Every later play must touch (orthogonally) at least one already-filled cell.
  - Letters cannot go on `blocked` cells or overwrite a different letter. A placement on a cell already holding the *same* letter is allowed: it is reused and spends no rack tile.
  - Letters placed must come from the player's rack.
- Players are 1–4; turns rotate in order.

Letter frequency tables (copies in the bag):

- **en** (104): E13 T9 A8 O8 I7 N7 S6 H6 R6 D4 L4 C3 U3 M2 W2 F2 G2 Y2 P2 B2 V1 K1 J1 X1 Q1 Z1
- **vi** (100): A9 Ă2 Â2 B2 C5 D3 Đ3 E4 Ê2 G4 H6 I6 K2 L3 M3 N9 O5 Ô3 Ơ2 P1 Q1 R2 S2 T6 U5 Ư2 V2 X1 Y3

### Scoring and game end

- Score for a place is the sum of the scores of every newly formed word. Exact formula, as implemented (`src/core/game/score.ts`):
  - `letterTotal = (number of letters in the word) + Σ (N − 1)` over tiles **newly placed this turn** that sit on a `letter-N` cell in that word;
  - `wordScore = letterTotal × Π M` over tiles **newly placed this turn** that sit on a `word-M` cell in that word;
  - existing board letters count 1 and never reapply their cell's multipliers.
  - A new tile belongs to every word it is in (main word and cross word), so its multipliers apply in each of them.
  - A cell with several effects multiplies them (letter factors together, word factors together).
- Highest total score wins; tied top scores share the win.
- The game ends when either:
  - every player has passed in a row (pass streak equals the player count; a solo game ends on the first pass), or
  - after a place, the player's rack is empty and the bag is empty.
- A place or an exchange resets the pass streak. There are no leftover-rack penalties.

### Boards: save and share

- Boards are saved and shared as JSON, either as a file or as a link. Both are in the board editor (see "Board editor" below).
- Board JSON **v1**:

```json
{ "version": 1, "width": 15, "height": 15, "cells": ["plain", "..."] }
```

  - `cells` is row-major, length `width * height`; each entry is a known cell type id. Unknown ids, bad sizes (outside 5–25), wrong lengths and unknown versions are rejected on load.
  - v1 stores built-in registry ids only; custom cell type definitions are not part of v1.
  - Core API: `serializeBoard(board)` and `parseBoard(input)` (JSON string or value; returns `{ ok, board }` or `{ ok: false, error }`).
  - The JSON does not require a start cell (a board in progress can be saved); playing one does.
- Board JSON **v2** (multi-mode, Unit A): `{ "version": 2, "pack": "lexcraft", "width": 15, "height": 15, "cells": [...], "config": {}, "data": null }`. `parseBoard` / `parseBoardFile` accept v1 (a Lexcraft board with an empty config) and v2; `serializeBoard` still writes v1, and `serializeBoardFile` writes v1 for a Lexcraft board with the default config and v2 only for another pack or a non-default config or data, so existing files and the editor round-trip are byte-identical. Unknown pack ids, versions, sizes, lengths and cell ids are rejected. `config` and `data` are checked by the pack, not by the file parser. The editor still writes v1.
- Share payload **v2** (multi-mode, Unit A): the v1 bytes with a pack byte after the version, `[2, pack, width, height, ...cells]`, where `pack` is the index in the pack id order (lexcraft, crossword, scrabble-like; append-only). `encodeBoardShare(board)` still writes v1; `encodeBoardShare(board, pack)` writes v2 for a pack other than lexcraft. v1 links keep decoding (to a Lexcraft board). `decodeBoardSharePayload` returns the pack; `decodeBoardShare` returns only the board. At most 319 characters (25×25) for v2. A v1 payload is a plain board and plays in any mode; a v2 payload only plays in its own mode.
- Session snapshot **v1** (schema and round-trip only; there is no "resume saved game" screen): `{ "format": "lexcraft.session", "version": 1, "pack": "lexcraft", "setup": {...}, "state": {...} }`, where `state` is the pack's `serialize` output. Core API: `toSessionSnapshot`, `fromSessionSnapshot`.

#### Board editor (Locked for the demo)

- Route `/editor`. Tap a cell to paint it with the selected cell type of the default catalog; drag pans and pinch/wheel zooms (same Phaser board as the game). Painting is tap-only, no drag-painting. Keyboard users can pan and zoom but cannot paint cells yet.
- Resize 5–25 per side. Cells keep their (x, y) with the top-left corner fixed: growing adds plain cells right and bottom, shrinking crops. If the board had a start cell and the crop removed all of them, the new centre `(floor(w/2), floor(h/2))` becomes `start`. A board without a start cell stays without one.
- Clear resets to plain with a centre start at the same size. Undo/redo (100 steps) cover paint, resize, clear, and opening a file or link.
- A playable board has at least one start cell (more than one is allowed). **Play this board** is disabled without one; **Add centre start** fixes it. Saving and sharing are allowed without a start cell.
- The edited board is kept in `localStorage` (`lexcraft.editor.draft`, Board JSON v1) and restored on the next visit.
- **File:** download `lexcraft-board-<W>x<H>.json` (Board JSON v1, one row per line); open a `.json` file through `parseBoard` (files over 256 KB are refused).
- **Link:** `/editor#board=<payload>`. The hash is never sent to a server, so links work on any static host and offline. Opening one loads the board in the editor (undo brings back the previous board) and removes the hash. The payload is `encodeBoardShare` (`src/core/board/board-share.ts`): bytes `[1, width, height, ...cells]` where each cell is a 3-bit index into the default catalog order (plain, blocked, start, letter-2, letter-3, word-2, word-3; this order is part of the format), written MSB first and padded with zero bits, as unpadded base64url. At most 318 characters (25×25), so URL length is not a practical limit. Like JSON v1, built-in catalog ids only.
- **Play:** the editor opens `/new-game?board=<payload>`. New Game shows the board instead of the size picker (players and language as usual; a link with a bad or start-less board shows an error and the size picker). Start goes to `/play?...&board=<payload>`, so the play URL alone restores the game setup, the custom board included; `width`/`height` are then ignored. A bad `board` on `/play` shows "Cannot start the game".

### Platform and delivery

- Mobile web / PWA first; desktop browsers must work too.
- The demo is an offline-capable PWA hostable on the web.
- No online multiplayer in the demo, except the temporary demo rooms (see "Temporary demo rooms"). Optional accounts, Friendly Bet and selfie avatars for those rooms are specified in "Accounts and profiles", "Friendly and Friendly Bet" and "Selfie avatar".

### Out of scope for the demo

- AI opponents or AI variants (planned later).
- Native mobile or desktop apps.
- Scrabble clones or Scrabble rules in the Lexcraft game. (A separate, genre-inspired pack exists; see "Pack: Scrabble-like". Its Q3 to Q8 rules are Locked and it is never Lexcraft branding.)
- Matchmaking and any forced sign-in. The temporary demo rooms list open rooms per venue only; optional Google accounts for those rooms are the one exception (see "Accounts and profiles"). Guests are never blocked.
- Online multiplayer, except the temporary demo rooms.

## Modes and rule packs

Plan: `docs/plans/2026-10-27-multi-mode-rule-packs.md`. Keios decided: one shared board/session schema, pluggable rule packs, Lexcraft stays pack #1 with its behavior frozen. Each pack section below has one owner so edits do not collide.

- **Shared schema** (`src/core/schema`): `PackId` (`lexcraft`, `crossword`, `scrabble-like`; append-only order), `Tile` (`letter`, optional `blank` and `value`; only the Scrabble-like pack may set them), `SessionSetup`, `SessionEnvelope` (players, scores, current player, status, winners, turn, plus the pack's own state), the closed `MoveEvent` set, and the session snapshot. Board cells are unchanged: the catalog is append-only and no new ids are added, so share payload v1 stays valid.
- **`RulePack`** (`src/core/packs/types.ts`): `defaultConfig`, `parseConfig`, `validateSetup`, `dictionaryNeeds`, `createState`, `validateMove`, `applyMove`, `scoreMove`, `legalMoveKinds`, `isFinished`, `serialize`, `deserialize`, plus capabilities (label, summary, player range, features) and `turnFlow`. Packs are pure and immutable, take randomness only from `env.random`, word validity only from the injected `Dictionary`, cell behavior only from the `CellTypeRegistry`, and never throw on illegal moves. The registry (`src/core/packs/registry.ts`) holds all three packs.
- **Play UI** (`src/features/play`): `/play` is pack-driven through `PackUi` (HUD, controls, board data, tap routing, a pure reducer) loaded lazily from `pack-ui-registry.ts`. `/play?mode=<lexcraft|crossword|scrabble-like>`; `mode` defaults to `lexcraft`, so every existing link keeps working. `puzzle=<sample-id>` is reserved for Crossword samples. A mode that is not implemented yet shows "Cannot start the game".
- **Board renderer** gained optional extension points (no-ops when absent): `BoardView.cornerLabels` (corner numbers) and `highlights` (tinted cell sets); `BoardTiles.values` (letter subscripts), `marks` (ok/wrong overlays) and `cursor` (cell-select outline). The plan called the corner numbers `labels`, which already means the centre cell mark, so the field is `cornerLabels`.

### Pack: Lexcraft

Owner: Unit A (done). The whole "Locked decisions (demo)" part of this file is this pack: 7-tile racks, shared bag, place/exchange/pass, count-based scoring with cell multipliers, start cell, dictionary OR across selected languages, game end rules, no letter values, no blanks. Config is `{}` (nothing configurable yet). `lexcraftPack.applyMove` is checked against the pre-refactor `placeMove` / `exchangeTiles` / `passTurn` by a golden test. The Lexcraft pack never gets letter values, blanks, a full-rack bonus or any other rule from another pack.

### Pack: Crossword

Owner: Unit B. **Implemented** (plan section 5.2). Open questions Q1, Q2 and Q9 below are **Locked** (Keios, 2026-10-28), set to the shipped plan defaults.

Rules:

- A solve-the-puzzle mode on the shared board. Black cells are `blocked`, white cells `plain`; no new cell ids. No start cell, no dictionary, no rack, no bag, no turns, no scoring.
- The puzzle is Crossword puzzle v1 (`title`, `language` en or vi, `solution`, `clues`, optional `author`, `width` and `height`). `solution` is row-major, one character per cell, `.` for black. Letters are the puzzle language's alphabet; vi solutions are toneless like vi tiles. A built-in puzzle is picked with `/play?mode=crossword&puzzle=<id>` (`mini-en-1`, `mini-vi-1`, hand-written for Lexcraft). A puzzle file is a Board file v2 with `pack: "crossword"` and the puzzle in `data`; crossword puzzles are not link-shared.
- Numbering is derived, never stored: scan row-major; a white cell gets the next number if it starts an across entry (no white cell to its left, one to its right) or a down entry (same, vertically). An entry has at least 2 letters; a single white cell between blacks gets no number. A white cell that is in no entry is invalid.
- A puzzle is valid only if the solution length and alphabet are right, its `.` cells equal the board's `blocked` cells, every derived entry has a clue and every clue has an entry. Errors name the cell or clue.
- Moves: `set-letter` (write or clear a letter in a white cell; refused on black or revealed cells and for letters outside the alphabet; clears that cell's check mark), `check` (cell, entry or grid: marks each filled cell `ok` or `wrong` against the solution, leaves empty cells unmarked, counts one check; refused with "nothing to check" when the scope is empty), `reveal` (cell or entry: fills from the solution, locks the cell, counts each revealed cell).
- The puzzle is solved when every white cell equals the solution (status `finished`, winner is the one player); a finished puzzle accepts no more moves. The result shows checks used and cells revealed. Revealed cells and checks do not stop a win.
- UI: entry numbers in cell corners, selected entry tint, clue bar with previous / next clue, tap the selected cell again to switch across / down, on-screen keyboard of the puzzle alphabet plus physical keys (letters, arrows, Backspace, Tab, Space), Clues list, Check and Reveal sheets, solved panel. Wrong cells carry a slash, not only a colour.

Locked answers (plan section 6; Keios, 2026-10-28):

- **Q1 players: Locked, solo only (exactly 1 player).** Pass-and-play or co-op crossword is deferred.
- **Q2 reveal: Locked, included** (cell and entry), counted in the result summary.
- **Q9 authoring: Locked, no editor authoring.** Puzzles are hand-authored JSON (built-in samples or a Board file v2); the board editor stays Lexcraft / Scrabble-like painting.

### Pack: Scrabble-like

Owner: Unit C. **Implemented; every number and rule below is Locked** (plan Q3 to Q8; Keios, 2026-10-28), set to the shipped defaults. A change to a number or rule needs Keios's say-so. "Scrabble-like" is an internal pack id only: the UI label is **Word Rack**, and the pack is a genre-inspired rack-and-premium word game, never Lexcraft branding. Its rules are not Lexcraft rules; the Lexcraft pack still has no letter values, blanks, full-rack bonus or end adjustment (a test pins that Lexcraft scores for the same board and move stay count-based).

Shared with Lexcraft (the same placement geometry): one straight line, gaps filled by letters already on the board, every formed word of 2+ letters in the dictionary (OR across the selected languages), the first play covers a `start` cell, later plays touch a letter, no overwriting, blocked cells. 1 to 4 local players, 7-tile racks refilled after a play, a shared bag, secret racks with the pass-the-device screen. No timers, no challenges.

| # | Topic | Locked |
| --- | --- | --- |
| Q3 | UI label | **Word Rack** (id stays `scrabble-like`). |
| Q4 | Tile tables | Pack data in `src/core/packs/scrabble-like/tables.ts`. **en**: a classic-style 100-tile table (98 letters + 2 blanks) with classic-style values (1 to 10). **vi**: the 29 toneless letters with the counts of the Lexcraft vi frequency table plus 2 blanks; values by one rule on the copies of a letter: 8 or more = 1, 5 to 7 = 2, 3 to 4 = 3, 2 = 4, 1 = 8 (rarer letter, higher value). Several languages: counts and blanks (2 per language) are summed; a letter in both tables keeps the value of the first chosen language. |
| Q5 | `fullRackBonus` | **50** when one play uses all 7 rack tiles; `0` disables. |
| Q6 | `exchangeMinBag` | **7**: an exchange needs at least 7 tiles in the bag (and at least as many as are swapped). |
| Q7 | End by passes | The game ends when **every player passes once in a row** (one pass in a solo game), as in Lexcraft; `maxScorelessTurns` sets another count. A play or an exchange resets the count, so two players swapping tiles cannot end the game by accident; only a full round of passes ends it. |
| Q8 | End adjustment | `standard`: when a player empties their rack with an empty bag, every other player loses the value of the tiles left on their rack and the player who went out gains their sum. When the game ends by passes, each player only loses their own rack value. `none` changes no score. The highest score wins, ties share. |

Tiles and scoring:

- **Blanks**: a blank scores 0, everywhere and for the rest of the game. It is played as a letter chosen when placed; that letter is the face letter, so the dictionary checks it as that letter. A blank can be exchanged. A rack shows it as `?`.
- **Score of a word** = (sum over its tiles of the tile value, times the letter factor of the cell for a **newly placed** tile) times (product of the word factors of the cells under newly placed tiles). Tiles already on the board count their face value and never trigger their cell again. A play scores the main word plus every cross word it forms (a new tile belongs to each word it is in), then adds the full-rack bonus once.
- **Premium cells** reuse the catalog ids `letter-2`, `letter-3`, `word-2`, `word-3` (no new cell types, share payload v1 stays valid).
- **Default board**: the **Premium 15×15** preset, an original symmetric layout (mirrored on both axes and the diagonal) with `start` in the centre and 4 premium kinds (`boards.ts`). `/play?mode=scrabble-like` with the plain default 15×15 board plays on it; any other board (an editor board, another size) is played as given and needs a `start` cell.
- **Settings** (`ScrabbleLikeConfig`, saved in `SessionSetup.config`): `fullRackBonus`, `exchangeMinBag`, `maxScorelessTurns` (`null` = one per player), `endAdjustment`. Defaults are the table above.
- **UI**: value subscripts on rack and board tiles, a blank letter picker, a score preview chip (words and bonus, before Play), a full-rack toast, and an end screen that lists each player's remaining rack points and score change next to the winner(s). Saved state is `serialize` / `deserialize` v1 (tiles carry `letter`, `value`, `blank`).

### Mode picker

Owner: Unit D. Implemented. Everything is read from the pack registry (`listRulePacks`, `PackCapabilities`); no page holds a list of modes.

- **Home** lists every registered mode (label and summary) under "Game modes"; each links to `/new-game?mode=<id>`. The main "New game" button opens `/new-game` (Lexcraft preselected).
- **`/new-game` search params**: `mode` (default `lexcraft`, unknown ids rejected), `puzzle` (preselects a preset or sample puzzle of that mode), `board` (editor share payload). No params, and `?board=` from the editor, are a Lexcraft game as before. Choosing a mode on the page updates `?mode=` in place (history is replaced), so going back from `/play` returns to the same mode; other choices (names, languages, size) reset.
- **What a mode changes**, from its capabilities:
  - Players: the pack's range. A solo mode (`min == max`) shows no count picker; otherwise a 1..max picker. Switching mode clamps the count; names and languages are kept.
  - Language picker: shown only when `languages` is `player-chosen`. Word lists are preloaded on Start only for those modes; a `puzzle-defined` mode sends no `languages`.
  - Board: `preset-only` shows the pack's puzzles/presets and no size picker or editor board (a custom board is ignored, with a note); with no preset yet, Start is disabled with a message. `editable` shows the editor board when `?board=` carries one, else the size picker; if the pack also has presets they are offered next to "Plain board, choose size" and the first one is the default.
- **`/play` link built by Start**: `mode` is omitted for Lexcraft, so its links are identical to those made before modes existed. Otherwise `mode`, `names`, `languages` (player-chosen only), and either `puzzle=<preset id>` (preset-only, or an editable mode on a preset), or `board` + `width` + `height` (editor board), or `width` + `height` (plain board). A preset id always travels as the `puzzle` param, also for Scrabble-like layouts.
- Controls are at least 44px, labelled and keyboard reachable (the mode and preset lists are native radio groups); the selection shows a check mark, not colour alone; icons are Phosphor.

### Final checklist

Owner: Unit E. Done (LEXC-20, 2026-10-28; results in the plan's closeout).

- Contract harness runs against every registered pack; cross-pack regression covers v1 boards and links, v2 files and session snapshots.
- Live walkthrough passed for Lexcraft, Crossword, Word Rack and the mode picker at 390x844 and 1280x800, including the offline PWA.
- Lexcraft rules are unchanged (golden test and the scrabble-like "Lexcraft unchanged" test).
- The UI never says "Scrabble"; the label is Word Rack.
- **Answers (all Locked by Keios, 2026-10-28, to the shipped defaults):** Q1 solo crossword, Q2 reveal included, Q3 label Word Rack, Q4 tile tables and values, Q5 full-rack bonus 50, Q6 exchange needs 7 tiles in the bag, Q7 end by passes (an exchange resets the count; only a full round of passes ends the game), Q8 standard end adjustment, Q9 no crossword authoring in the editor.

## Temporary demo rooms

Locked by Keios on 2026-10-27. Plan: `docs/plans/2026-10-27-demo-room-join.md`.

- **Allowed:** online rooms (create, pick, join; two to four phones, one shared board, private racks) are allowed for the **Beer House pilot**. This is an explicit exception to the demo's "no online multiplayer" and "no matchmaking" lines; it applies to the rooms path only.
- **Temporary:** a thin path to get real phones into one real game on the live site. It is built so it can be deleted (one core module `src/core/rooms/`, one `server/` folder, one feature folder, one deploy stack, one Caddy block). Removal checklist: plan section 12.3. When it is removed, delete this section and the matching "except the temporary demo rooms" notes.
- **Rules unchanged:** rooms run the unchanged Lexcraft rules from this file (letters, racks, place/exchange/pass, scoring, game end, dictionaries). The server is authoritative and calls the same core engine. Nothing in rooms adds, changes or replaces a rule; Lexcraft stays not Scrabble.
- **Everything else stays as locked:** AI opponents, payments, money-handling rewards, native apps, multi-mode rule packs and every other Locked decision above are unchanged. Local pass-and-play and the offline PWA keep working without the rooms server.
- **Room administration** (not Lexcraft rules): see Q3 and Q4 below.

### Locked answers (Q1–Q7)

All locked by Keios on 2026-10-27.

| # | Topic | Locked |
| --- | --- | --- |
| Q1 | Build order against multi-mode Unit A | Rooms are built **before** multi-mode Unit A; Unit A rebases onto them. |
| Q2 | Beer House room defaults | **vi-first** (Vietnamese is the default language, en stays selectable) and a **15×15** board. |
| Q3 | Abandoned game | No turn timer. After a player has been disconnected for **5 minutes**, the other player(s) may **End game**, which closes the room with **no winner** recorded. |
| Q4 | Seats | Default **2**, maximum **4** (the host chooses). Online minimum is 2. |
| Q5 | Printable QR images | **One pinned devDependency** (a QR SVG generator) is allowed, for the table QR kit only. |
| Q6 | Stack name and port | `lexcraft-rooms` on port **3021** is acceptable (R4 re-checks that the port is free). |
| Q7 | Guest-facing notices | Show the **venue/table chip** and a **nickname-only line** (no personal data is collected, only a nickname). This holds for guests. Signed-in players are covered by "Accounts and profiles" and the privacy page. |

## Accounts and profiles

Plan: `docs/plans/2026-10-28-beer-house-phase1.md` (units A0 to A4). **Approved defaults** (Keios said "implement everything" on 2026-10-28; every plan section 9 default stands until Keios answers differently). Not Lexcraft rules: accounts are administration around the temporary demo rooms and never enter `src/core/packs`, `src/core/game` or scoring.

- **Optional.** Sign-in is Google only, through Better Auth (no custom auth layer). Nothing requires it: local play, the editor, the offline PWA and QR table join work as a guest and never prompt. No email/password, no other provider, no anonymous accounts (Q3: guests are ticketless; their matches are stored without a user link and are not claimed after a later sign-in).
- **Account service** `account/` (Bun, stack `lexcraft-account`, `127.0.0.1:3022`, SQLite in a named volume) owns Better Auth, profiles, match records and avatars. It is separate from the rooms server, which stays authoritative for games and keeps working with the account service down. Caddy sends `/api/auth/*` and `/api/account/*` to it; `/api/account/internal/*` is `404` at the edge and needs a bearer token.
- **Profile** (`Profile` in `src/core/account`): `userId`, `nickname` (same sanitising as a room nickname, 1 to 16 characters, first value is the Google given name or "Khách"), `avatarId`, `ageAffirmedAt`, `updatedAt`. The Google name, email and picture URL stay inside Better Auth and are never copied into the profile or logs. The nickname on a seat is whatever the player typed; the profile only prefills it (Q16).
- **Room ticket.** A signed-in client asks `POST /api/account/ticket` for a 60-second HMAC-SHA256 ticket `v1.<base64url(payload)>.<signature>` with payload `{ uid, avatar, exp }` (`exp` in epoch seconds; fixed key order; ASCII JSON). The rooms server verifies it with the shared `ACCOUNT_TICKET_SECRET` and no network call; a valid ticket binds the seat to `uid` (server side only, never in a `RoomView`) and supplies the seat's avatar id. An invalid, expired, forged, over-long or longer-lived-than-60-s ticket is refused (`ticket-invalid`); the client fetches one fresh ticket, then joins as a guest. Rejoin by seat token needs no ticket. Core contract: `encodeTicket` / `decodeTicket` / `verifyTicket` over a `TicketSigner` port and a clock; verification never throws.
- **Sessions** last 90 days, refreshed daily. In-app browsers (Zalo, Facebook/Messenger, Instagram, Line, Android `wv`) cannot do Google OAuth: show an open-in-browser hint instead of starting it (Q13).
- **Match records.** When a room completes, is ended by a player (Q3) or expires while playing, the rooms server posts one `MatchRecordInput` (key: room id, idempotent) to the account service, retrying in memory (5 s, 30 s, 2 min) and then logging `account-record-dropped` (the one accepted loss window). The record is strict JSON (`parseMatchRecordInput`, canonical form `serializeMatchRecordInput`): venue, table, pack, agreement mode and text, reason (`completed` | `ended` | `expired`), start and finish times, and one entry per seat with nickname, `userId` or `null` for a guest, score and result (`win` | `loss` | `tie` | `none`; `none` for every seat unless the game completed). Signed-in users see their last 50 matches; guest rows are stored but cannot be shown to anyone without an account.

  Built in F2: the rooms server hands every record to `server/account-client.ts` (fire and forget; configured by `ACCOUNT_INTERNAL_URL` + `ACCOUNT_INTERNAL_TOKEN`, both optional, nothing is posted when either is missing). A network error, a timeout, a `5xx`, `408` or `429` is retried after 5 s, 30 s and 2 min; any other refusal (`400`, `401`, `403`, `404`) is dropped at once, with the same `account-record-dropped` log. Logs carry the room code and counts only. The account service stores a record in `match_record` + `match_player` (migration `010`), first write wins per room key (`created` / `duplicate`); `GET /api/account/matches?before=<finishedAt ms>&limit=<1..50>` returns the caller's own matches newest first with the opponents' nicknames and `me` on the caller's seat. A seat whose user id has no account row (deleted before a late retry) is stored as an anonymised guest. Account deletion unlinks the user's seats and replaces their nickname with "Đã xoá" (the record stays for the opponent).
- **Data lifecycle.** Self-service delete removes user, sessions, profile and avatars; match rows keep the record with the user link removed and the nickname replaced by "Đã xoá" (Q15). Retention: until the user deletes the account or 24 months, whichever first; the 24-month purge job is a follow-up (Q12). Daily local snapshot (14 kept) plus an on-demand pull script (Q14). The privacy copy (vi and en) is a draft for Keios, not legal advice (Q17).
- **Secrets** live only in host env files read by compose `env_file`; nothing secret is in git or passes through Komodo. Without Google credentials the UI hides sign-in and everything else still ships (Q1).

## Friendly and Friendly Bet

Approved defaults (same status as above). **Room administration, not a rule:** the agreement is recorded and shown; Lexcraft does not move money, confirm that anything was bought, track whether the treat happened (Q10), or change the engine, scoring or any pack. It exists in online rooms only (it needs the server), never in local pass-and-play.

- **Modes** (`ChallengeMode`): `friendly` (default; no reward recorded) and `friendly-bet` (a free-text social agreement such as "loser treats winner a drink"). A Friendly Bet is exactly two seats (Q9); rooms of three or four play Friendly.
- **Description** (`sanitizeRewardDescription`, shared by core rooms and the account validator): NFC, whitespace runs collapse to one space, trimmed, capped at 80 code points; control, format (bidi, zero-width) and lone-surrogate characters reject the text instead of being repaired; empty is an error. Idempotent. `parseChallenge` also requires the stored text to be in its cleaned form.
- **Presets** (equal prominence, then free text): loser treats winner to a beer, to a tea or water, to a light snack, or custom (Q8). The create form always shows: "Thỏa thuận vui, tự nguyện. Có thể bỏ qua hoặc chọn đồ không cồn. Lexcraft không xử lý tiền hay đồ uống." Wording is "thỏa thuận vui", never gambling or money words; no UI string may mention money, payment or the other game.
- **Age tick** (Q11): before creating or agreeing to a bet the player ticks "Tôi từ 18 tuổi trở lên" (soft affirmation, no hard block); stored on the profile for signed-in users, in `localStorage` for guests; the `agree` message carries `ageAffirmed: true` and the server refuses without it.
- **Client (F3, `features/rooms/challenge/`):** the create form is one labelled choice, "Chơi vui" preselected (nothing else to fill in or tick); "Chơi vui có thỏa thuận" is disabled with a reason unless the room has exactly 2 seats, and opens the presets, the free text and, once per device, the 18+ box. A preset's stored description is the short treat ("một ly bia", "một ly trà/nước", "một món ăn nhẹ"; English "a beer", "a tea or soft drink", "a light snack") so the result line reads "{loser} mời {winner}: một ly bia". Text follows the account language toggle (vi default for Vietnamese browsers). The voluntary note shows on the create form and in the lobby. The host's proposal is sent in the `POST /api/rooms` body (`challenge`) and later edited with the `challenge` message; the host never taps Đồng ý.
- **Flow:** the host's proposal is visible to every seat; the joiner must agree or leave; any change by the host clears all agreements; the server refuses Start until every seat agreed (`challenge-not-agreed`); once the game starts the agreement is frozen; a seat that leaves the lobby drops its agreement.
- **Agreement state (core rooms, F1):** the host's proposal counts as the host's agreement (the host needs no `agree`), every other seat stores the time it agreed, a different proposal clears them, and every non-host `agree` carries `ageAffirmed: true` or is refused (`challenge-invalid`). The age tick at create time is the client's gate (F3). The outcome (`decided` with winner and loser seats, `tie`, `no_winner`) and the final scores are fixed when a started game finishes, is ended or expires, and feed the match record; a lobby that never started has none.
- **Outcome from the engine's `winners`:** one winner: "{loser} mời {winner}: {description}"; tie: "Hòa. Không ai phải khao."; ended or expired game: "Ván không có người thắng. Thỏa thuận không áp dụng." The result screen never asks whether the treat happened.
- **Stored** for every finished room (plain Friendly too, with no reward text): one match record per room. See "Accounts and profiles" for the shape.

## Selfie avatar

Approved defaults (same status as above). Plan unit group V; the provider and image pipeline are decided by the V0 research note (`docs/research/2026-10-28-avatar-provider.md`), so those two choices stay open here until it lands.

- **One fixed house style**, `lexcraft-pub-v1`: a flat, friendly, shoulders-up cartoon portrait with bold outlines and a warm pub palette on a plain coloured background. The prompt lives in code with a version; the user supplies only the selfie. No style picker, no user prompts, no editing. A new look is a new version (`lexcraft-pub-v2`); old avatars keep theirs (Q7).
- **Consent** (version `v1`): an unticked, explicit consent sheet names the AI provider and says the selfie is used only to make the avatar and is not kept; the client sends `X-Selfie-Consent: v1` and the server refuses without it. The browser crops to a square, downsizes to at most 768 px and re-encodes (this drops EXIF) before upload.
- **The selfie is never stored.** It exists in memory for one request; it is not written to disk or the database and never logged (a test searches the data directory and logs for it). Only the stylised output is stored, plus the consent version and time. Provider-side retention follows its paid-API terms, verified in V0 (Q5).
- **Quotas** (Q6): 5 generations per day per signed-in user, 10 per day per guest bucket (device IP hashed with a daily salt; raw IPs are not stored), and a global daily cap (default 150) as a hard cost ceiling. A provider failure does not consume quota. `AVATAR_PROVIDER=off` is the kill switch.
- **Studio** (`/avatar`, guests and signed-in; unit V2): consent sheet first (two unticked boxes: agree to send the photo to Google (Gemini API), and 18 or older; the 18+ line becomes a note once affirmed), then camera or file pick, a square crop with zoom and pan, upload, progress with cancel, and a preview with use / make another / throw away. Ready-made avatars and remove are always on the page. The consent says the selfie is not kept, Google may keep a copy up to 55 days for abuse detection and does not train on it, and that tries are limited per day (5 per account). Nothing is sent before consent.
- **Fallbacks always work:** initials on a colour, and stock avatars in the same style.
- **Identity of an avatar** (`AvatarId`): 16 random bytes as 22-character unpadded base64url, an unguessable capability but not a secret (anyone in a room sees it). Served at `/api/account/avatar/<id>.webp`, immutable cache. Stored images are WebP (JPEG only if V0 picks that pipeline); selfie uploads accept JPEG, PNG or WebP. A signed-in user's avatar is `profile.avatarId`; a guest keeps `{ id, deleteKey }` in `localStorage` (the delete key has the same format and is secret) and can attach it after signing in. In rooms the avatar shows on lobby seats, the score bar and game over, with initials as the fallback.

## Technical direction

### Locked

- **Language:** TypeScript.
- **Game board rendering:** Phaser 3, used for the board (rendering, pan/zoom, input, animation).
- **App UI and data:** TanStack (Router for navigation, Query for async state, others only if needed) for menus, settings, and board editor screens.
- **Separation:** the rules engine is plain TypeScript, independent of Phaser and the UI. It holds game state, move validation, and scoring, so it can be tested alone and reused later (e.g. by AI).
- **Engine API:** `createGame(setup, { dictionary, cellTypes?, random? })` returns an immutable `GameState` (board, letters grid, bag, racks, scores, current player, status, pass streak, winners). `placeMove`, `exchangeTiles` and `passTurn` return `{ ok: true, state }` or `{ ok: false, error }` and never mutate. They live in `src/core/packs/lexcraft` and `src/core/game` re-exports them; the same game is also reachable through `lexcraftPack` (a `RulePack`, see "Modes and rule packs").
- **Test runner:** `bun:test` (`bun test`), tests in `src/core/__tests__`.
- **Platform:** mobile web / PWA first.
- **Package manager:** bun.
- **Framework and bundler:** TanStack Start in SPA mode (static client build, no SSR) on Vite. UI is Tailwind CSS plus shadcn/ui-style components, with Phosphor Icons.
- **Hosting:** static build served by nginx in a Komodo stack on the OpfaOS EC2, behind host Caddy and Cloudflare at `lexcraft.openfarmgroup.com`. Details in `docs/deploy.md`.
- **PWA:** web manifest in `public/` and a Workbox service worker generated after the build (`scripts/build-sw.ts`) that precaches the static build (including the word lists) and falls back to `/_shell.html`.

### Open

- Backend beyond the temporary demo rooms server and the optional account service (the demo is offline-first; link sharing needs none, so a backend is otherwise only relevant for community features).
- Persistence mechanism for saved games (IndexedDB or localStorage later); not needed by the rules engine. The editor draft already uses localStorage (see Board editor).
- Saved library of several named boards (the demo keeps one draft plus files and links).

## Later (not in the demo)

- AI opponents/variants, built on the plain-TypeScript rules engine.
- Online multiplayer beyond the temporary demo rooms, forced accounts, and community board sharing.
- Native apps.
