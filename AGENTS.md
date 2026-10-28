# DOX framework

- DOX is highly performant AGENTS.md hierarchy installed here
- Agent must follow DOX instructions across any edits

## Core Contract

- AGENTS.md files are binding work contracts for their subtrees
- Work products, source materials, instructions, records, assets, and durable docs must stay understandable from the nearest applicable AGENTS.md plus every parent AGENTS.md above it

## Read Before Editing

1. Read the root AGENTS.md
2. Identify every file or folder you expect to touch
3. Walk from the repository root to each target path
4. Read every AGENTS.md found along each route
5. If a parent AGENTS.md lists a child AGENTS.md whose scope contains the path, read that child and continue from there
6. Use the nearest AGENTS.md as the local contract and parent docs for repo-wide rules
7. If docs conflict, the closer doc controls local work details, but no child doc may weaken DOX

Do not rely on memory. Re-read the applicable DOX chain in the current session before editing.

## Update After Editing

Every meaningful change requires a DOX pass before the task is done.

Update the closest owning AGENTS.md when a change affects:

- purpose, scope, ownership, or responsibilities
- durable structure, contracts, workflows, or operating rules
- required inputs, outputs, permissions, constraints, side effects, or artifacts
- user preferences about behavior, communication, process, organization, or quality
- AGENTS.md creation, deletion, move, rename, or index contents

Update parent docs when parent-level structure, ownership, workflow, or child index changes. Update child docs when parent changes alter local rules. Remove stale or contradictory text immediately. Small edits that do not change behavior or contracts may leave docs unchanged, but the DOX pass still must happen.

## Hierarchy

- Root AGENTS.md is the DOX rail: project-wide instructions, global preferences, durable workflow rules, and the top-level Child DOX Index
- Child AGENTS.md files own domain-specific instructions and their own Child DOX Index
- Each parent explains what its direct children cover and what stays owned by the parent
- The closer a doc is to the work, the more specific and practical it must be

## Child Doc Shape

- Create a child AGENTS.md when a folder becomes a durable boundary with its own purpose, rules, responsibilities, workflow, materials, or quality standards
- Work Guidance must reflect the current standards of the project or user instructions; if there are no specific standards or instructions yet, leave it empty
- Verification must reflect an existing check; if no verification framework exists yet, leave it empty and update it when one exists

Default section order:
- Purpose
- Ownership
- Local Contracts
- Work Guidance
- Verification
- Child DOX Index

## Style

- Keep docs concise, current, and operational
- Document stable contracts, not diary entries
- Put broad rules in parent docs and concrete details in child docs
- Prefer direct bullets with explicit names
- Do not duplicate rules across many files unless each scope needs a local version
- Delete stale notes instead of explaining history
- Trim obvious statements, repeated rules, misplaced detail, and warnings for risks that no longer exist

## Closeout

1. Re-check changed paths against the DOX chain
2. Update nearest owning docs and any affected parents or children
3. Refresh every affected Child DOX Index
4. Remove stale or contradictory text
5. Run existing verification when relevant
6. Report any docs intentionally left unchanged and why

## User Preferences

When the user requests a durable behavior change, record it here or in the relevant child AGENTS.md

### Project

Lexcraft is a customizable crossword board game. It is **not** Scrabble. See `README.md` and `DESIGN.md`.

### Scope

- The repo has a demo app skeleton (see `README.md`). Only do what the current task asks.
- Do not add dependencies unless the task needs them.
- Do not add a git remote, push, or commit unless the user asks.
- AI opponents/variants are planned later; do not build them in the demo.
- Multi-mode rule packs (Lexcraft, Crossword, Scrabble-like on one shared schema) follow `docs/plans/2026-10-27-multi-mode-rule-packs.md` and the "Modes and rule packs" section of `DESIGN.md`. Units A–E are done (schema, `RulePack`, pack-driven `/play`, Crossword, Word Rack, mode picker, contract tests, release; see the plan's closeout). New work on modes needs a new plan or Keios's say-so.
- Online rooms are a **temporary demo path** for the Beer House pilot (Keios, 2026-10-27; see `DESIGN.md` "Temporary demo rooms" and `docs/plans/2026-10-27-demo-room-join.md`). It uses the unchanged Lexcraft rules and stays removable. Build it only through the plan's work units (R0–R6); other online multiplayer, AI and variants are still later.
- Beer House Phase 1 (optional Google accounts via Better Auth, Friendly / Friendly Bet, selfie avatar) follows `docs/plans/2026-10-28-beer-house-phase1.md`, which Keios approved to implement in full on 2026-10-28; its plan section 9 defaults stand until Keios answers (recorded in `DESIGN.md` "Accounts and profiles", "Friendly and Friendly Bet", "Selfie avatar"). Build it only through the plan's work units (A0–Z) and its file ownership table (5.2). Friendly Bet is room administration, never a rule: it stays out of `src/core/packs` and `src/core/game`, has no money, and does not track fulfilment. Guests are never blocked and never asked to sign in.

### Deploy

- Auto-deploy is mandatory. After any meaningful change that ships (under `src/`, `public/`, `server/`, `deploy/`, build config, or anything else that lands in the PWA `dist/client` or the `lexcraft-rooms` image) is committed on main, the owning agent MUST run `./deploy.sh -y` without waiting to be asked.
- Skip only when Keios says skip deploy, or the change is docs-only or otherwise leaves the shipped artifacts (`dist/client`, the rooms bundle and image) unchanged.
- Redeploying `lexcraft-rooms` ends live games; `deploy.sh` redeploys it only when its inputs changed (see `docs/deploy.md`).
- Prerequisites: `opfa-deploy` on `PATH`, Komodo key, SSH alias `opfaos`, `cf` and `jq`. Preview with `./deploy.sh --dry-run`. Details and failure notes: `docs/deploy.md`.
- Report the deploy result (or why it was skipped) in the closeout.

### Game rules

- Do not invent Scrabble rules or copy Scrabble mechanics (tile bag, premium-square scoring, letter values, etc.) and present them as Lexcraft rules. The Lexcraft pack stays free of letter values, blanks and bonuses; a separate `scrabble-like` pack (internal id, never Lexcraft branding) may have them only as its `DESIGN.md` section defines them.
- If a rule is not defined in `DESIGN.md`, treat it as undecided: ask or record it as an open question instead of making it up.
- Keep rules data-driven and configurable, since the board is customizable.
- The rules engine is plain TypeScript, independent of Phaser and the UI.

### Stack preferences

- Package manager is **bun** (`bun install`, `bun run <script>`); commit `bun.lock`.
- Test runner is **bun:test** (`bun test`).
- TypeScript (strict mode when a project is set up).
- Phaser 3 for the game board where a game renderer is useful.
- TanStack (Router, Query, etc.) for app UI and data, only where needed.
- Mobile web / PWA first.
- Prefer small, well-known, pinned dependencies. Flag anything unusual.

### Working style

- Keep changes small and focused; one concern per change.
- Read existing files before editing, and match the existing style.
- Update `DESIGN.md` when a design decision changes.
- Do not ignore or delete `README.md`, `AGENTS.md`, or `DESIGN.md`.

### Language

- All docs, code, comments, and commit messages: English.
- When talking directly to Keios, casual Vietnamese is preferred. This applies to chat only, not to files in the repo.

### Architecture Principles

Code follows **Clean Architecture**: dependencies point inward (entities → use cases → adapters → frameworks). Business rules never depend on UI, DB, or framework details.

#### SOLID

- **S**: One reason to change per module
- **O**: Extend behavior with new types, not edits to stable code
- **L**: Subtypes must honor base contracts
- **I**: Small, role-specific interfaces
- **D**: Inner layers depend on abstractions, not concrete frameworks

#### Frontend: feature layer

Organize by feature under `features/<name>/` (components, hooks, api, types). Features may import `shared/`; `shared/` never imports features. Export only the public surface via `index.ts`.

#### Deep modules

Prefer modules with **simple interfaces and substantial hidden complexity**. Avoid shallow pass-through wrappers. Split only when a module hides real complexity — not to hit arbitrary file-size limits.

#### Design patterns

Use GoF patterns when they match a recurring problem — not for decoration. Catalog: https://refactoring.guru/design-patterns/catalog

#### UI design: Apple HIG

Design every UI against the [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) and its eight [design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles): Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight. Get people straight to the task, make actions reversible, give clear feedback, explain every permission and data use, keep visuals and interactions consistent, and treat accessibility as a requirement from the start. On Apple platforms, follow the platform, Foundations, Patterns, and Components pages and prefer system components. On other platforms, apply the principles and Foundations without copying Apple-only conventions. Icons stay on Phosphor (below).

#### UI icons

Use [Phosphor Icons](https://github.com/phosphor-icons/homepage#phosphor-icons) for every icon in the UI. Pick the official package for the stack (React: `@phosphor-icons/react`, Vue: `@phosphor-icons/vue`, web: `@phosphor-icons/web`, or the matching port). Do not mix in another icon set.

## Child DOX Index

Root-level docs and files owned by this file:

- `README.md` — project overview, run/build instructions
- `.gitignore` — `.tanstack/` (TanStack Start local scratch) stays ignored; dated research briefs `docs/research/YYYY-MM-DD-*.md` are committed; other files in `docs/research/` stay ignored scratch; `.data/` (local account service SQLite and snapshots) is ignored
- `DESIGN.md` — demo design: locked decisions vs open implementation details
- `package.json`, `bun.lock`, `tsconfig.json`, `vite.config.ts`, `components.json`, `scripts/`, `public/` — tooling and static assets; `public/dictionaries/` holds the committed en/vi word lists plus `NOTICE.txt`, regenerated only by `bun run dictionaries` (`scripts/fetch-dictionaries.ts`, `scripts/lib/vi-syllables.ts`); keep `NOTICE.txt` and `DESIGN.md` in step with any source or license change (`scripts/komodo-deploy.sh`, `ensure-dns.sh`, `install-caddy-site.sh` are deploy steps called by `deploy.sh`; `account-secrets.sh` (+ its test) and `account-backup.sh` are the operator's host-env and snapshot tools for the account stack, see `docs/deploy.md`; `scripts/table-qr.ts` makes the git-ignored `qr/*.svg` table QR codes with the one devDependency `qrcode-generator`, see `docs/venue-qr.md`)
- `docs/plans/` — dated implementation plans (`2026-10-27-multi-mode-rule-packs.md`, `2026-10-27-demo-room-join.md`, `2026-10-28-beer-house-phase1.md`); plans only, no code; a plan's decisions live in `DESIGN.md` once locked. The Beer House Phase 1 plan (accounts via Better Auth, Friendly Bet, selfie avatar; units A0–Z) has Keios's implement-all approval with plan defaults ("approved defaults" in `DESIGN.md`, not Locked): build it only through its work units
- `deploy.sh`, `.dockerignore` — deploy entry point (wraps `opfa-deploy`; canonical call `./deploy.sh -y`) and image build context filter
- `docs/deploy.md` — deploy shape and runbook for OpfaOS (`lexcraft.openfarmgroup.com`)
- `docs/venue-qr.md` — how to make and print table QR codes for venues (temporary demo rooms, plan R5)
- `docs/venue-script.md` — one-page venue script for the owner and floor staff (QR placement, what staff say and never say, what to do when something breaks); draft for Keios's review, no money/stake wording (Beer House Phase 1, unit Z)
- `.cursor/rules/LOOP.mdc` — loop engineering rules installed by sync-loop (do not edit by hand)
- `.cursor/loop.jsonc` — loop tracker metadata (placeholders until Keios sets a project)

Child docs:

- `src/AGENTS.md` — app source: layers, feature layout, Phaser boundary
- `src/core/AGENTS.md` — plain TypeScript rules engine (via `src/AGENTS.md`)
- `deploy/AGENTS.md` — nginx, rooms and account images, Komodo composes, Caddy site for OpfaOS
- `server/AGENTS.md` — temporary demo rooms server (Bun HTTP + WebSocket, plan R2): config, rooms service, rules adapter `room-engine.ts`, tests. Removable with the rooms feature
- `src/features/rooms/AGENTS.md` — temporary demo rooms client (plan R3): Rooms, Lobby, online Play, connection hook, viewer adapter, fake transport. Removable with the rooms feature
- `src/core/packs/AGENTS.md` — rule packs: `RulePack` types, registry, shared placement geometry, the Lexcraft pack (via `src/core/AGENTS.md`); its children own the Crossword and Scrabble-like packs
- `src/features/play/AGENTS.md` — pack-driven play shell, `PackUi`, `shared-ui`, the Lexcraft screens (via `src/AGENTS.md`); its children own the Crossword and Word Rack UI
- `src/core/rooms/` — temporary demo rooms core (plan R1); covered by `src/core/AGENTS.md`, no own doc. Removable with the rooms feature
- `src/core/account/` — account contracts (Beer House Phase 1, unit A0): profile, room ticket codec, match-record validator, challenge/reward sanitiser, avatar id, `AccountApi` route table types; pure, frozen after A0, covered by `src/core/AGENTS.md`, no own doc
- `src/features/account/AGENTS.md` — account client (plan unit A3): chip, Google sign-in with the in-app-browser guard, `/account`, `/privacy`; session layer in `src/shared/auth/`, `Avatar` display in `src/features/avatar/`
- `src/features/avatar/AGENTS.md` — avatar studio client (plan unit V2): `/avatar` consent sheet, browser crop and re-encode, upload with polling, stock picker, guest record, attach after sign-in; client of `account/avatar/`
- `account/AGENTS.md` — the account service (plan unit A1; Bun, Better Auth, SQLite): config, composition root, Better Auth facade, route registry, match records (F2), avatars (V1), migrations, erase registry, snapshots, tests. Owns profiles, match records and avatars; imports only the `src/core/account` contracts. Separate from `server/` so redeploying it never ends a game.
