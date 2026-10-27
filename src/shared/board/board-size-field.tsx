import { Minus, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { DEFAULT_BOARD_HEIGHT, DEFAULT_BOARD_WIDTH, MAX_BOARD_SIZE, MIN_BOARD_SIZE } from '@/core'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'

export interface BoardSize {
  width: number
  height: number
}

const PRESETS: readonly BoardSize[] = [
  { width: 10, height: 10 },
  { width: DEFAULT_BOARD_WIDTH, height: DEFAULT_BOARD_HEIGHT },
  { width: 20, height: 20 },
]

const clamp = (n: number) => Math.min(MAX_BOARD_SIZE, Math.max(MIN_BOARD_SIZE, Math.round(n)))

interface DimensionProps {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
}

/** Stepper plus typed input; typing is free, the value is clamped on commit. */
function Dimension({ id, label, value, onChange }: DimensionProps) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])

  const commit = () => {
    const parsed = Number.parseInt(draft, 10)
    const next = Number.isNaN(parsed) ? value : clamp(parsed)
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= MIN_BOARD_SIZE}
          onClick={() => onChange(clamp(value - 1))}
        >
          <Minus aria-hidden weight="bold" size={16} />
        </Button>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={MIN_BOARD_SIZE}
          max={MAX_BOARD_SIZE}
          className="px-1 text-center"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= MAX_BOARD_SIZE}
          onClick={() => onChange(clamp(value + 1))}
        >
          <Plus aria-hidden weight="bold" size={16} />
        </Button>
      </div>
    </div>
  )
}

export function BoardSizeField({
  width,
  height,
  onChange,
}: BoardSize & { onChange: (size: BoardSize) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Size presets" className="grid grid-cols-3 gap-2">
        {PRESETS.map((preset) => {
          const selected = preset.width === width && preset.height === height
          return (
            <Button
              key={preset.width}
              type="button"
              aria-pressed={selected}
              variant={selected ? 'default' : 'outline'}
              onClick={() => onChange(preset)}
            >
              {preset.width}×{preset.height}
            </Button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Dimension id="board-width" label="Width" value={width} onChange={(next) => onChange({ width: next, height })} />
        <Dimension id="board-height" label="Height" value={height} onChange={(next) => onChange({ width, height: next })} />
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        Board: {width}×{height} ({width * height} cells)
      </p>
    </div>
  )
}
