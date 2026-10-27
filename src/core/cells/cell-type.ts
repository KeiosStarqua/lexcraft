/**
 * Cell type model. Cell types are data, not hard-coded board logic: the board
 * only stores a CellTypeId, and everything else is looked up in a registry.
 *
 * DESIGN.md (Locked): the default catalog is plain, blocked, start, letter-2,
 * letter-3, word-2, word-3. The editor may define more by combining effects.
 */
export type CellTypeId = string

export type CellEffect =
  /** Multiplies the letter contribution of a newly placed tile on this cell. */
  | { readonly kind: 'letter-multiplier'; readonly factor: number }
  /** Multiplies every word that contains a newly placed tile on this cell. */
  | { readonly kind: 'word-multiplier'; readonly factor: number }
  /** Cell cannot hold a letter. */
  | { readonly kind: 'blocked' }
  /** The first play of a game must cover a start cell. */
  | { readonly kind: 'start' }

export interface CellTypeDefinition {
  readonly id: CellTypeId
  readonly label: string
  readonly description: string
  /** Fill colour as `#rrggbb`, used by renderers and the editor palette. */
  readonly color: string
  readonly effects: readonly CellEffect[]
}

export function isBlockedCell(type: CellTypeDefinition): boolean {
  return type.effects.some((effect) => effect.kind === 'blocked')
}

export function isStartCell(type: CellTypeDefinition): boolean {
  return type.effects.some((effect) => effect.kind === 'start')
}

/** Product of all letter multipliers on the cell (1 when none). */
export function letterFactor(type: CellTypeDefinition): number {
  return type.effects.reduce(
    (product, effect) => (effect.kind === 'letter-multiplier' ? product * effect.factor : product),
    1,
  )
}

/** Product of all word multipliers on the cell (1 when none). */
export function wordFactor(type: CellTypeDefinition): number {
  return type.effects.reduce(
    (product, effect) => (effect.kind === 'word-multiplier' ? product * effect.factor : product),
    1,
  )
}
