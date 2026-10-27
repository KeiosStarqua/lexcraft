import { CornersOut, MagnifyingGlassMinus, MagnifyingGlassPlus } from '@phosphor-icons/react'
import { Button } from '@/shared/ui/button'
import type { BoardControls } from './use-board-game'

/** Zoom buttons floating over a board (the parent must be `relative`). */
export function ZoomControls({ controls }: { controls: BoardControls }) {
  return (
    <div role="group" aria-label="Board view" className="absolute right-3 bottom-3 flex flex-col gap-2">
      <Button variant="secondary" size="icon" aria-label="Zoom in" onClick={controls.zoomIn}>
        <MagnifyingGlassPlus aria-hidden size={22} />
      </Button>
      <Button variant="secondary" size="icon" aria-label="Zoom out" onClick={controls.zoomOut}>
        <MagnifyingGlassMinus aria-hidden size={22} />
      </Button>
      <Button variant="secondary" size="icon" aria-label="Fit board" onClick={controls.fit}>
        <CornersOut aria-hidden size={22} />
      </Button>
    </div>
  )
}
