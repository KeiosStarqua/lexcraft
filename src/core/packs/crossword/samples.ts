import type { CrosswordPuzzle } from './puzzle'

/** A built-in puzzle, picked with `/play?mode=crossword&puzzle=<id>`. */
export interface CrosswordSample {
  readonly id: string
  readonly label: string
  readonly puzzle: CrosswordPuzzle
}

/**
 * Hand-written for Lexcraft (no third-party puzzle data). The vi sample uses
 * toneless letters like the vi tiles: THANH, TRANG, HƯƠNG and GƯƠNG are all
 * valid toneless syllables of `public/dictionaries/vi.txt`.
 */
export const CROSSWORD_SAMPLES: readonly CrosswordSample[] = [
  {
    id: 'mini-en-1',
    label: 'Mini 1 (English, 5×5)',
    puzzle: {
      title: 'Mini 1',
      language: 'en',
      author: 'Lexcraft',
      width: 5,
      height: 5,
      // C R A N E
      // L . B . A
      // A L O N G
      // M . D . E
      // S T E E R
      solution: 'CRANE' + 'L.B.A' + 'ALONG' + 'M.D.E' + 'STEER',
      clues: {
        across: {
          '1': 'Tall wading bird, or a machine that lifts',
          '4': 'Together with, as in "___ with"',
          '5': 'Guide a boat or a car',
        },
        down: {
          '1': 'Shellfish with hinged shells',
          '2': 'Home, in a formal word',
          '3': 'Keen and willing',
        },
      },
    },
  },
  {
    id: 'mini-vi-1',
    label: 'Mini 1 (Tiếng Việt, 5×5)',
    puzzle: {
      title: 'Mini 1 (Tiếng Việt)',
      language: 'vi',
      author: 'Lexcraft',
      width: 5,
      height: 5,
      // T H A N H
      // R . . . Ư
      // A . . . Ơ
      // N . . . N
      // G Ư Ơ N G
      solution: 'THANH' + 'R...Ư' + 'A...Ơ' + 'N...N' + 'GƯƠNG',
      clues: {
        across: {
          '1': 'Vật dài và mảnh, như thanh kiếm (không dấu)',
          '3': 'Vật phản chiếu hình ảnh của bạn (không dấu)',
        },
        down: {
          '1': 'Một mặt giấy trong cuốn sách (không dấu)',
          '2': 'Mùi thơm của hoa (không dấu)',
        },
      },
    },
  },
]

export function getCrosswordSample(id: string): CrosswordSample | undefined {
  return CROSSWORD_SAMPLES.find((sample) => sample.id === id)
}
