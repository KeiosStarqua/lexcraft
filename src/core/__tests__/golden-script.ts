import { createDefaultBoard, setCell, type Placement } from '@/core'

/** One seat at the table: whatever API drives the game (legacy actions or a RulePack). */
export interface GoldenDriver {
  rack(): readonly string[]
  place(placements: readonly Placement[]): string
  exchange(letters: readonly string[]): string
  pass(): string
  /** Compact fingerprint of the whole state after the last step. */
  fingerprint(): string
}

/** Premium cells, a blocked cell and the centre start: enough variety to exercise scoring. */
export function goldenBoard() {
  let board = createDefaultBoard()
  board = setCell(board, 6, 7, 'letter-3')
  board = setCell(board, 9, 7, 'word-2')
  board = setCell(board, 8, 9, 'letter-2')
  board = setCell(board, 0, 0, 'blocked')
  return board
}

/**
 * A scripted two-player game: first play, a rejected play, a cross play,
 * exchange, a rejected exchange, two passes (ends the game), a play after
 * the end. Returns one line per step.
 */
export function playGolden(d: GoldenDriver): string[] {
  const lines: string[] = []
  const log = (label: string, outcome: string) => lines.push(`${label} -> ${outcome} | ${d.fingerprint()}`)

  const first = d.rack().slice(0, 3)
  log('p0 first play', d.place(first.map((letter, i) => ({ x: 6 + i, y: 7, letter }))))

  const diag = d.rack().slice(0, 2)
  log('p1 not in line', d.place([{ x: 1, y: 1, letter: diag[0] as string }, { x: 3, y: 4, letter: diag[1] as string }]))

  const down = d.rack().slice(0, 2)
  log('p1 cross play', d.place(down.map((letter, i) => ({ x: 8, y: 8 + i, letter }))))

  log('p0 exchange 2', d.exchange(d.rack().slice(0, 2)))
  log('p1 exchange nothing', d.exchange([]))
  log('p1 pass', d.pass())
  log('p0 pass ends the game', d.pass())
  log('p1 play after end', d.place([{ x: 5, y: 7, letter: d.rack()[0] as string }]))
  return lines
}

export interface GoldenSnapshot {
  readonly current: number
  readonly status: string
  readonly winners: readonly number[]
  readonly scores: readonly number[]
  readonly racks: readonly (readonly string[])[]
  readonly bag: readonly string[]
  readonly letters: readonly (string | null)[]
  readonly width: number
}

/** Same fingerprint for every driver, so equal states give equal text. */
export function fingerprintOf(s: GoldenSnapshot): string {
  const placed = s.letters.flatMap((letter, i) =>
    letter === null ? [] : [`${i % s.width},${Math.floor(i / s.width)}=${letter}`],
  )
  return [
    `cur=${s.current}`,
    s.status,
    `w=[${s.winners}]`,
    `s=[${s.scores}]`,
    ...s.racks.map((rack, i) => `r${i}=${rack.join('')}`),
    `bag=${s.bag.length}:${s.bag.slice(-4).join('')}`,
    `L=${placed.join(' ')}`,
  ].join(' ')
}
