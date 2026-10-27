import type { CellTypeDefinition, CellTypeId } from './cell-type'

/** Id of the base cell type every new board is filled with. */
export const PLAIN_CELL_ID: CellTypeId = 'plain'

export const PLAIN_CELL: CellTypeDefinition = {
  id: PLAIN_CELL_ID,
  label: 'Plain',
  description: 'An ordinary cell with no special effect.',
  color: '#e7e5e4',
  effects: [],
  sample: false,
}

/**
 * Sample special cells for the editor stub. Placeholders only: not the final
 * catalog and not a multiplier table (both Open in DESIGN.md).
 */
export const SAMPLE_CELL_TYPES: readonly CellTypeDefinition[] = [
  {
    id: 'sample-blocked',
    label: 'Blocked',
    description: 'Sample: a cell that cannot hold a letter.',
    color: '#44403c',
    effects: [{ kind: 'blocked' }],
    sample: true,
  },
  {
    id: 'sample-multiplier-2',
    label: 'Multiplier ×2',
    description: 'Sample: a cell with a ×2 multiplier effect.',
    color: '#7dd3fc',
    effects: [{ kind: 'multiplier', factor: 2 }],
    sample: true,
  },
  {
    id: 'sample-multiplier-3',
    label: 'Multiplier ×3',
    description: 'Sample: a cell with a ×3 multiplier effect.',
    color: '#fda4af',
    effects: [{ kind: 'multiplier', factor: 3 }],
    sample: true,
  },
]

/** Open registry: add cell types by registering them, not by editing code. */
export class CellTypeRegistry {
  private readonly types = new Map<CellTypeId, CellTypeDefinition>()

  register(definition: CellTypeDefinition): this {
    if (this.types.has(definition.id)) {
      throw new Error(`Cell type "${definition.id}" is already registered`)
    }
    this.types.set(definition.id, definition)
    return this
  }

  has(id: CellTypeId): boolean {
    return this.types.has(id)
  }

  /** Returns the definition, falling back to plain for unknown ids. */
  get(id: CellTypeId): CellTypeDefinition {
    return this.types.get(id) ?? PLAIN_CELL
  }

  list(): readonly CellTypeDefinition[] {
    return [...this.types.values()]
  }
}

export function createDefaultCellTypeRegistry(): CellTypeRegistry {
  const registry = new CellTypeRegistry().register(PLAIN_CELL)
  for (const type of SAMPLE_CELL_TYPES) registry.register(type)
  return registry
}
