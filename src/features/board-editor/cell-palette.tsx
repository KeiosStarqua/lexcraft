import { useMemo } from 'react'
import { createDefaultCellTypeRegistry, type CellTypeId } from '@/core'
import { cellLabel } from '@/shared/board'
import { cn } from '@/shared/lib/cn'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'

interface CellPaletteProps {
  selected: CellTypeId
  onSelect: (id: CellTypeId) => void
}

/** The cell types of the registry as a radio group; the selected one is painted on tap. */
export function CellPalette({ selected, onSelect }: CellPaletteProps) {
  const types = useMemo(() => createDefaultCellTypeRegistry().list(), [])
  const current = types.find((type) => type.id === selected)

  return (
    <Card>
      <CardTitle id="palette-heading">Cell types</CardTitle>
      <div role="radiogroup" aria-labelledby="palette-heading" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {types.map((type) => {
          const active = type.id === selected
          return (
            <button
              key={type.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelect(type.id)}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-lg border p-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active ? 'border-ring bg-accent ring-2 ring-ring' : 'border-border bg-background hover:bg-accent',
              )}
            >
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border text-xs font-bold text-stone-900"
                style={{ backgroundColor: type.color, color: type.id === 'blocked' ? '#fafaf9' : undefined }}
              >
                {cellLabel(type)}
              </span>
              <span className="font-medium">{type.label}</span>
            </button>
          )
        })}
      </div>
      {current ? <CardDescription aria-live="polite">{current.description}</CardDescription> : null}
    </Card>
  )
}
