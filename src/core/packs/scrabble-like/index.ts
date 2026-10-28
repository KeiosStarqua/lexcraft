import { createStubPack } from '../shared'

/**
 * Stub: registered so the registry and URL contract are complete; Unit C
 * implements the pack. "Scrabble-like" is an internal pack id only; the UI
 * label follows plan Q3 (proposed default "Word Rack").
 */
export const scrabbleLikePack = createStubPack(
  'scrabble-like',
  {
    label: 'Word Rack',
    summary: 'A rack-and-premium word game with letter values. Not available yet.',
    players: { min: 1, max: 4 },
    languages: 'player-chosen',
    board: 'editable',
    boardPresets: [],
    features: {
      rack: true, bag: true, exchange: true, pass: true,
      clues: false, check: false, reveal: false,
      letterValues: true, blanks: true, handoffScreen: true,
    },
  },
  'sequential',
)
