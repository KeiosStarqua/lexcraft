# Lexcraft Design

High-level design. Details are intentionally left open until decided.

## Concept

Lexcraft is a crossword-style board game. Players place words on a shared board so they interlock like a crossword. The board is customizable: size, layout, and special cells are configurable rather than fixed.

It is **not** Scrabble. Scoring, tiles, and turn rules are Lexcraft's own and must be specified here before being implemented.

## Goals

- A clear, fun crossword-style game played on a configurable board.
- Board customization as a core feature, not an afterthought.
- Playable on phones through the browser; installable as a PWA.

## Platform

- Mobile web / PWA first; desktop browsers should work too.
- No native app in v0.

## Technical direction

- **Language:** TypeScript.
- **Game board rendering:** Phaser 3, used where a canvas/game renderer helps (board, tiles, animations, input).
- **App UI and data:** TanStack (Router for navigation, Query for async/server state, others only if needed) for menus, lobby, settings, and board editor screens.
- **Separation:** keep game rules/state logic in plain TypeScript, independent of Phaser and UI, so it can be tested and reused (e.g. by AI later).
- Bundler, package manager, test runner, and backend: undecided.

## Customizable board (to be defined)

Open questions, to be resolved before implementation:

- Board shape and size limits
- Special cells and what they do
- Word validation: dictionary source and languages
- Turn structure and player count
- Scoring and win conditions
- How custom boards are saved and shared

## Out of scope for v0

- Full AI opponents or AI variants (planned later)
- Scrabble rules or Scrabble clones
- Native mobile apps
- Accounts, matchmaking, and online multiplayer (to be reconsidered)

## Later

- AI opponents/variants, built on the pure-TypeScript rules engine
- Board sharing and community boards
