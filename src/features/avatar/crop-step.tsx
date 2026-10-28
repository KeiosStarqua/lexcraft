import { useEffect, useRef } from 'react'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Label } from '@/shared/ui/label'
import type { Lang } from '@/features/account/lang'
import { avatarCopyFor } from './copy'
import { MAX_ZOOM, MIN_ZOOM, planCrop } from './crop'
import { drawCrop, type LoadedPhoto } from './reencode'

export interface CropAdjust {
  zoom: number
  panX: number
  panY: number
}

interface CropStepProps {
  lang: Lang
  photo: LoadedPhoto
  adjust: CropAdjust
  busy: boolean
  onAdjust: (adjust: CropAdjust) => void
  onSend: () => void
  onOther: () => void
}

const PREVIEW_PIXELS = 480

/** Square crop with a live preview inside a circle (how the avatar will sit), zoom and pan as sliders so it works by keyboard and touch. */
export function CropStep({ lang, photo, adjust, busy, onAdjust, onSend, onOther }: CropStepProps) {
  const copy = avatarCopyFor(lang)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const planned = planCrop(photo.width, photo.height, adjust)

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas !== null && planned.ok) drawCrop(canvas, photo, planned.plan, PREVIEW_PIXELS)
  }, [photo, planned])

  return (
    <Card>
      <CardTitle>{copy.cropTitle}</CardTitle>
      <CardDescription>{copy.cropHelp}</CardDescription>
      <div className="relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-xl bg-muted">
        <canvas ref={canvasRef} role="img" aria-label={copy.cropPreview} className="size-full" />
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.4)] ring-2 ring-white" />
      </div>
      <div className="flex flex-col gap-3">
        <Slider label={copy.zoom} min={MIN_ZOOM} max={MAX_ZOOM} step={0.05} value={adjust.zoom} onChange={(zoom) => onAdjust({ ...adjust, zoom })} />
        <Slider label={copy.panX} min={-1} max={1} step={0.05} value={adjust.panX} disabled={!planned.ok || photo.width - planned.plan.crop.side <= 0} onChange={(panX) => onAdjust({ ...adjust, panX })} />
        <Slider label={copy.panY} min={-1} max={1} step={0.05} value={adjust.panY} disabled={!planned.ok || photo.height - planned.plan.crop.side <= 0} onChange={(panY) => onAdjust({ ...adjust, panY })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={onSend}>
          {busy ? copy.preparing : copy.cropSend}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onOther}>
          {copy.cropOther}
        </Button>
      </div>
    </Card>
  )
}

interface SliderProps {
  label: string
  min: number
  max: number
  step: number
  value: number
  disabled?: boolean
  onChange: (value: number) => void
}

function Slider({ label, min, max, step, value, disabled, onChange }: SliderProps) {
  return (
    <Label className="flex flex-col gap-1">
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full accent-primary disabled:opacity-50"
      />
    </Label>
  )
}
