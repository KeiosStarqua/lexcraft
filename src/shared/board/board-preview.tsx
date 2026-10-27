import { createDefaultCellTypeRegistry, type Board } from '@/core'
import { cn } from '@/shared/lib/cn'

const registry = createDefaultCellTypeRegistry()

/** Non-interactive miniature of a board, drawn with plain DOM (cheap and printable). */
export function BoardPreview({ board, className }: { board: Board; className?: string }) {
  return (
    <div
      role="img"
      aria-label={`Board preview, ${board.width} by ${board.height}`}
      className={cn('grid w-full gap-px rounded-lg border border-border bg-border p-px', className)}
      style={{
        gridTemplateColumns: `repeat(${board.width}, minmax(0, 1fr))`,
        aspectRatio: `${board.width} / ${board.height}`,
      }}
    >
      {board.cells.map((id, index) => (
        <span key={index} style={{ backgroundColor: registry.get(id).color }} />
      ))}
    </div>
  )
}
