import type { CellTypeDefinition, CellTypeId } from './cell-type'

export const PLAIN_CELL_ID: CellTypeId = 'plain'
export const BLOCKED_CELL_ID: CellTypeId = 'blocked'
export const START_CELL_ID: CellTypeId = 'start'
export const LETTER_2_CELL_ID: CellTypeId = 'letter-2'
export const LETTER_3_CELL_ID: CellTypeId = 'letter-3'
export const WORD_2_CELL_ID: CellTypeId = 'word-2'
export const WORD_3_CELL_ID: CellTypeId = 'word-3'

export const PLAIN_CELL: CellTypeDefinition = {
  id: PLAIN_CELL_ID,
  label: 'Plain',
  description: 'An empty ordinary cell with no special effect.',
  color: '#e7e5e4',
  effects: [],
}

/** DESIGN.md (Locked): the default cell catalog. */
export const DEFAULT_CELL_TYPES: readonly CellTypeDefinition[] = [
  PLAIN_CELL,
  {
    id: BLOCKED_CELL_ID,
    label: 'Blocked',
    description: 'Cannot hold a letter.',
    color: '#44403c',
    effects: [{ kind: 'blocked' }],
  },
  {
    id: START_CELL_ID,
    label: 'Start',
    description: 'The first play must cover a start cell.',
    color: '#fde68a',
    effects: [{ kind: 'start' }],
  },
  {
    id: LETTER_2_CELL_ID,
    label: 'Letter ×2',
    description: 'A newly placed letter counts double in each word it is in.',
    color: '#7dd3fc',
    effects: [{ kind: 'letter-multiplier', factor: 2 }],
  },
  {
    id: LETTER_3_CELL_ID,
    label: 'Letter ×3',
    description: 'A newly placed letter counts triple in each word it is in.',
    color: '#3b82f6',
    effects: [{ kind: 'letter-multiplier', factor: 3 }],
  },
  {
    id: WORD_2_CELL_ID,
    label: 'Word ×2',
    description: 'Each word containing a newly placed letter here is doubled.',
    color: '#fda4af',
    effects: [{ kind: 'word-multiplier', factor: 2 }],
  },
  {
    id: WORD_3_CELL_ID,
    label: 'Word ×3',
    description: 'Each word containing a newly placed letter here is tripled.',
    color: '#ef4444',
    effects: [{ kind: 'word-multiplier', factor: 3 }],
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
  const registry = new CellTypeRegistry()
  for (const type of DEFAULT_CELL_TYPES) registry.register(type)
  return registry
}
