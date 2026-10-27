/**
 * Cell type model. Cell types are data, not hard-coded board logic: the board
 * only stores a CellTypeId, and everything else is looked up in a registry.
 *
 * DESIGN.md: the real catalog and the multiplier table are Open. Effects here
 * are the minimum shape needed to render and edit cells; their scoring
 * semantics (e.g. what a multiplier applies to) are undecided.
 */
export type CellTypeId = string

export type CellEffect =
  /** Scoring multiplier. What it multiplies (letter, word, ...) is Open. */
  | { readonly kind: 'multiplier'; readonly factor: number }
  /** Cell cannot hold a letter. */
  | { readonly kind: 'blocked' }

export interface CellTypeDefinition {
  readonly id: CellTypeId
  readonly label: string
  readonly description: string
  /** Fill colour as `#rrggbb`, used by renderers and the editor palette. */
  readonly color: string
  readonly effects: readonly CellEffect[]
  /** True for placeholder types that exist to exercise the system. */
  readonly sample: boolean
}
