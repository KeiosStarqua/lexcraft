import { X } from '@phosphor-icons/react'
import { useEffect, useId, type ReactNode } from 'react'
import { Button } from '@/shared/ui/button'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
}

/**
 * A modal sheet: bottom-aligned on a phone, centered on a wide screen. Closes
 * with the close button, a tap outside, or Escape.
 */
export function Sheet({ title, onClose, children }: SheetProps) {
  const titleId = useId()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/40 md:items-center md:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-2xl border border-border bg-background shadow-lg md:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-2 p-3 pb-1">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <Button variant="ghost" size="icon" aria-label="Close" autoFocus onClick={onClose}>
            <X aria-hidden size={22} />
          </Button>
        </div>
        <div className="overflow-y-auto p-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  )
}
