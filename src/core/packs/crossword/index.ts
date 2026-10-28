import { createStubPack } from '../shared'

/** Stub: registered so the registry and URL contract are complete; Unit B implements the pack. */
export const crosswordPack = createStubPack(
  'crossword',
  {
    label: 'Crossword',
    summary: 'Solve a crossword puzzle on the shared board. Not available yet.',
    players: { min: 1, max: 1 },
    languages: 'puzzle-defined',
    board: 'preset-only',
    boardPresets: [],
    features: {
      rack: false, bag: false, exchange: false, pass: false,
      clues: true, check: true, reveal: true,
      letterValues: false, blanks: false, handoffScreen: false,
    },
  },
  'free',
)
