# AGENTS.md

Guidance for coding agents working in the Lexcraft repo.

## What this project is

Lexcraft is a customizable crossword board game. It is **not** Scrabble. See `README.md` and `DESIGN.md` for context.

## Scope

- The repo is at the scaffolding stage. Only do what the current task asks.
- Do not add app code, install dependencies, or set up a bundler unless explicitly asked.
- Do not add a git remote, push, or commit unless the user asks.
- AI opponents/variants are planned later; do not build them in v0.

## Stack preferences

- TypeScript (strict mode when a project is set up).
- Phaser 3 for the game board where a game renderer is useful.
- TanStack (Router, Query, etc.) for app UI and data, only where needed.
- Mobile web / PWA first.
- Prefer small, well-known, pinned dependencies. Flag anything unusual.

## Game rules

- **Do not invent Scrabble rules** or copy Scrabble mechanics (tile bag, premium-square scoring, letter values, etc.) and present them as Lexcraft rules.
- If a rule is not defined in `DESIGN.md`, treat it as undecided: ask or record it as an open question instead of making it up.
- Keep rules data-driven and configurable, since the board is customizable.

## Working style

- Keep changes small and focused; one concern per change.
- Read existing files before editing, and match the existing style.
- Update `DESIGN.md` when a design decision changes.
- Do not ignore or delete `README.md`, `AGENTS.md`, or `DESIGN.md`.

## Language

- All docs, code, comments, and commit messages: English.
- When talking directly to Keios, casual Vietnamese is preferred. This applies to chat only, not to files in the repo.
