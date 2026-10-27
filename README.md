# Lexcraft

Lexcraft is a customizable crossword board game. Players build words on a shared board in crossword style, and the board itself can be customized (layout, size, special cells, rules to be defined in `DESIGN.md`).

Lexcraft is **not** Scrabble. It does not copy Scrabble's tile bag, scoring, or rules. Its own rules are defined in this repo as the design evolves.

AI opponents/variants are planned for later and are not part of the first version.

## Status

Early scaffolding. This repo currently contains documentation only — no app code, no dependencies installed yet.

## Planned stack

- **Language:** TypeScript
- **Game board:** Phaser 3 (where a canvas/game renderer is useful)
- **App UI / data:** TanStack (Router, Query, and others as needed)
- **Platform:** mobile via web / PWA first

Tooling choices (bundler, package manager, test runner) are not decided yet.

## Opening the repo

```bash
cd /home/keios/repos/opfa-games/lexcraft
```

Start with:

- `README.md` — this file
- `DESIGN.md` — high-level product and technical design
- `AGENTS.md` — guidance for coding agents working in this repo
