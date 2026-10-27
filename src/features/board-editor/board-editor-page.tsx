import { useMemo } from 'react'
import { createBoard, createDefaultCellTypeRegistry } from '@/core'
import { Badge } from '@/shared/ui/badge'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { PageShell } from '@/shared/ui/page-shell'

/**
 * Stub. The shipped editor must author, edit and play custom boards
 * (DESIGN.md); for now this shows the cell type registry and a blank board.
 */
export function BoardEditorPage() {
  const registry = useMemo(() => createDefaultCellTypeRegistry(), [])
  const board = useMemo(() => createBoard(), [])

  return (
    <PageShell title="Board editor" description="Design a custom board. Editing tools are coming.">
      <Card>
        <CardTitle>Cell types</CardTitle>
        <CardDescription>
          Cell types come from a registry. These samples are placeholders, not the final catalog.
        </CardDescription>
        <ul className="grid gap-2 sm:grid-cols-2">
          {registry.list().map((type) => (
            <li key={type.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
              <span
                aria-hidden
                className="size-8 shrink-0 rounded-md border border-border"
                style={{ backgroundColor: type.color }}
              />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {type.label}
                  {type.sample ? <Badge>Sample</Badge> : null}
                </span>
                <span className="text-xs text-muted-foreground">{type.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle>
          Board {board.width}×{board.height}
        </CardTitle>
        <CardDescription>Preview of a blank default board.</CardDescription>
        <div
          role="img"
          aria-label={`Blank ${board.width} by ${board.height} board`}
          className="grid aspect-square w-full gap-px rounded-lg border border-border bg-border p-px"
          style={{ gridTemplateColumns: `repeat(${board.width}, minmax(0, 1fr))` }}
        >
          {board.cells.map((id, index) => (
            <span key={index} style={{ backgroundColor: registry.get(id).color }} />
          ))}
        </div>
      </Card>
    </PageShell>
  )
}
