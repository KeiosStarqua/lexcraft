# src/core

## Purpose

Lexcraft rules engine: plain TypeScript game model, organised as a shared session schema plus pluggable rule packs (Lexcraft, Crossword, and Scrabble-like shown as Word Rack). Rules are defined in `DESIGN.md`; this code implements them exactly.

## Ownership

- `schema/` — shared session schema (plan unit A): `PackId` / `PACK_IDS` (append-only), `Tile`, `SessionSetup`, `SessionEnvelope`, `PackEnv`, the closed `MoveEvent` / `MoveKind` sets, `Result` helpers, session snapshot v1 header (`parseSnapshotHeader`), and the envelope JSON helpers packs use in `serialize` / `deserialize` (`serializeEnvelope`, `parseEnvelope`, `serializeSetup`, `parseSetup`). Frozen for units B, C, D after A (plan 7.1)
- `packs/` — rule packs and their registry; see `packs/AGENTS.md`
- `board/` — `Board`, size limits (5–25), `createDefaultBoard`, board JSON v1 and v2 (`serializeBoard`, `parseBoard`, `serializeBoardFile`, `parseBoardFile`), editing helpers (`resizeBoard`, `clearBoard`, `ensureStartCell`, `hasStartCell`), compact share payload v1 and v2 (`encodeBoardShare`, `decodeBoardShare`, `decodeBoardSharePayload`, `decodePlayableBoardShare`; formats in `DESIGN.md`)
- `cells/` — cell effects (`letter-multiplier`, `word-multiplier`, `blocked`, `start`) and `CellTypeRegistry` with the locked default catalog
- `dictionary/` — `Dictionary` contract, normalization, stub and union dictionaries, language list (`DEMO_LANGUAGES` = en, vi), real word lists (`word-list.ts`: `loadDictionary`, `createLanguageDictionary`, `loadGameDictionary`, `WordListSource` port)
- `tiles/` — letter frequency tables, bag, seeded `Random`, shuffle
- `game/` — compatibility shim only: re-exports the Lexcraft engine (`GameState`, `createGame`, `placeMove` / `exchangeTiles` / `passTurn`, `analyzePlacement`, scoring) from `packs/lexcraft`; callers and the existing tests keep importing it from `@/core`
- `rooms/` — temporary demo rooms (plan R1; Beer House pilot, `DESIGN.md` "Temporary demo rooms"). Pure and removable as a unit; it uses the unchanged Lexcraft rules and adds none. Plan: `docs/plans/2026-10-27-demo-room-join.md`
  - `types.ts` (`Room`, `RoomPlayer`, `RoomConfig`, `RoomView`, `RoomListing`, `RoomError`, the `RoomEngine` port), `constants.ts` (limits, defaults, timeouts), `code.ts` (room code, token, id helpers), `nickname.ts`
  - `commands.ts` — `createRoom` (optional `challenge`), `joinRoom`, `leaveRoom`, `startRoom` (refuses `challenge-not-agreed`), `submitMove`, `setConnected`, `endAbandoned` / `canEndGame` (Q3), `expireRooms`; unit F1 added `setChallenge` (host, lobby, clears agreements) and `agreeChallenge` (own seat, lobby, `ageAffirmed: true`)
  - `challenge.ts` — Friendly / Friendly Bet inside a room (plan F1): `ChallengeInput`, `normalizeChallenge` (sanitises through `account/challenge`), `seatAgreed` / `allAgreed` (the host's proposal counts as the host's agreement; plain Friendly has nothing to accept), `computeOutcome`. `Room.challenge`, `RoomPlayer.agreedAt`, `Room.startedAt` and `Room.outcome` (`decided` / `tie` / `no_winner`, winner and loser seats, final scores; computed once when a started game finishes, is ended or expires, so scores survive `closed` dropping the engine state). The engine, scoring and packs are untouched
  - `match-record.ts` — `buildMatchRecord(room, reason)`: pure, deterministic, `null` unless the room really ended that way or the result would fail `parseMatchRecordInput`
  - `view.ts` — `viewFor` (the only thing that leaves the server per seat), `toListing` / `listOpenRooms`
  - `protocol.ts` — wire protocol v1 (`parseClientMessage`, `serialize`, `errorMessage`); frozen once R1 merges, changes go through the conductor. Unit F1 added the client messages `challenge` (`{ challenge: { mode, description? } }`, raw text, cleaned by the command) and `agree` (`{ ageAffirmed: true }`), the errors `challenge-invalid` / `challenge-not-agreed` and the optional `RoomView.challenge` (`mode`, `description`, `agreed[]` by seat, `allAgreed`, `outcome`); the view never carries scores arrays, times or user ids of the challenge. Unit A4 added only optional fields: `join.ticket` (size-checked, verified by the server), `join.avatarId` (dropped if malformed), `players[].avatar` in the view and the error `ticket-invalid`; `RoomPlayer.userId` is internal and `viewFor` never emits it
  - `stub-engine.ts` — `createStubRoomEngine` (real core functions with the stub dictionary) for tests and offline UI; the real adapter is the server's `room-engine.ts` (R2)
- `account/` — account contracts (Beer House Phase 1, plan unit A0, `docs/plans/2026-10-28-beer-house-phase1.md`; `DESIGN.md` "Accounts and profiles"). Pure and frozen after A0; imported by the future `account/` service, `server/` and the client so they cannot drift. It is not a rule pack and adds no game rule
  - `constants.ts` (ticket ttl, challenge modes, reward length, avatar format and style, `ACCOUNT_INTERNAL_PREFIX`), `base64url.ts` (strict unpadded base64url), `profile.ts` (`Profile`, `parseProfileUpdate`, `initialNickname`)
  - `ticket.ts` — `encodeTicket` / `decodeTicket` / `verifyTicket` over the `TicketSigner` port and a clock (HMAC lives in each service, never here); verification returns `{ ok: false }`, never throws
  - `challenge.ts` — `ChallengeMode`, `sanitizeRewardDescription`, `parseChallenge` (shared by `rooms/` in F1 and the match-record validator)
  - `match-record.ts` — `MatchRecordInput`, `parseMatchRecordInput`, canonical `serializeMatchRecordInput`; `avatar.ts` — `AvatarId` and mime allow-lists; `api.ts` — `AccountApi` route table as types
- `__tests__/` — bun tests and shared test helpers (`account-*.test.ts` pin the account contracts); `pack-contract.test.ts` (contract harness for every pack) and `packs-regression.test.ts` (v1/v2 boards, links, snapshots)
- `index.ts` — the only public surface; features import from `@/core`

## Local Contracts

- No React, Phaser, TanStack, DOM, or other browser/framework imports. `Math.random` is only the default for an injected `Random`.
- State is immutable. Actions return `{ ok: true, state }` or `{ ok: false, error }` and never throw for illegal moves; `createGame` and `createBoard` throw on invalid setup.
- Word validity comes only from the injected `Dictionary`; cell behaviour only from the injected `CellTypeRegistry`.
- In the Lexcraft pack letters carry no point values. Do not add Scrabble tile values, bag counts, or premium-square scoring to it. Only the `scrabble-like` pack (its own `DESIGN.md` section, plan unit C) may have letter values, blanks and bonuses.
- Packs implement `RulePack` (`packs/types.ts`): pure and immutable, `{ ok: false }` instead of throwing for illegal moves, randomness only via `env.random`, `deserialize(serialize(s))` deep-equal, bad saved data rejected not thrown. The shared schema and `packs/shared` are frozen after unit A; a change goes through the conductor. The existing `__tests__/game.test.ts`, `board.test.ts`, `board-edit.test.ts` and `dictionary.test.ts` are the behavior-freeze checks for Lexcraft and are not edited to make a refactor pass.
- Word lists come in through the `WordListSource` port; core never fetches or reads files. Lookup keys always go through `normalizeWord` / `stripTones` (no second normalization). Tests use `createStubDictionary` when they need permissive acceptance and the committed lists (`readWordListFile` in `__tests__/helpers.ts`) for dictionary behaviour.
- `rooms/` rules: commands are immutable and return `{ ok, room }` or `{ ok: false, error }` (never throw); time (`now`) and randomness (`Random`) are injected, and production tokens need a CSPRNG-backed `Random`. Moves reach the rules only through the `RoomEngine` port. Opponent racks, the bag letters and tokens must never appear in a `RoomView` (tests pin this); build snapshots only with `viewFor`. Room administration (expiry, Q3 End game, seats) is not a Lexcraft rule; do not add game rules here.
- `account/` rules: no crypto, clock or network of its own (ports and injected time only); no `userId`, ticket or token in anything meant for other seats; text from users is sanitised or rejected, never trusted. It may import `rooms/constants` and `rooms/nickname` directly (never `rooms/index`), and `rooms/` may import `account/challenge` the same way, so the two do not form a cycle. Friendly Bet is room administration: nothing in `account/` touches `packs/` or `game/`. Changing a frozen contract goes through the conductor (plan 5.1); the golden ticket and match-record tests pin the wire formats.
- A change to a rule, table, or scoring formula must update `DESIGN.md` in the same change. The share payload indexes `DEFAULT_CELL_TYPES` in order, so reordering or inserting catalog entries breaks existing links (a test pins the order); append only, and revise the payload version if the bit width must grow past 8 types.

## Work Guidance

- Add a cell effect by extending `CellEffect` and the helpers in `cells/cell-type.ts`, not by special-casing ids.
- Add a language by adding a frequency table in `tiles/letter-tables.ts`, listing it in `DEMO_LANGUAGES`, and committing a word list in `public/dictionaries/` with its notice and `DESIGN.md` entry.

## Verification

- `bun test` and `bun run typecheck`.

## Child DOX Index

- `packs/AGENTS.md` — `RulePack` types, registry, shared placement geometry, the Lexcraft pack; its children own the Crossword and Scrabble-like packs
- `rooms/` and `account/` have no own doc (this file covers them)
