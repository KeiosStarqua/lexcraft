/**
 * Pure sizing math for the selfie that leaves the browser (plan 4.3): a square
 * crop, a downsize to at most 768 px and the quality steps of the JPEG
 * re-encode. The canvas work lives in `reencode.ts`; every number comes from here.
 */

/** Longest side of the uploaded square (DESIGN.md "Selfie avatar"). */
export const UPLOAD_MAX_SIDE = 768
/** Hard cap the server enforces on the request body (2 MiB). */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024
/** Largest file the picker accepts before decoding; phones produce up to a few MB. */
export const PICK_MAX_BYTES = 25 * 1024 * 1024
/** Smaller photos are refused: a face needs some pixels. */
export const MIN_SOURCE_SIDE = 128
/** The zoom slider range (1 = whole short side). */
export const MIN_ZOOM = 1
export const MAX_ZOOM = 3
/** JPEG qualities tried in order until the file fits `UPLOAD_MAX_BYTES`. */
export const JPEG_QUALITY_STEPS: readonly number[] = [0.9, 0.8, 0.7, 0.55]

export interface CropRect {
  /** Top-left corner of the square in source pixels. */
  readonly sx: number
  readonly sy: number
  /** Side of the square in source pixels. */
  readonly side: number
}

export interface CropPlan {
  readonly crop: CropRect
  /** Side of the output canvas in pixels. */
  readonly outSide: number
}

export type CropProblem = 'too-small' | 'invalid'

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/**
 * The square cut out of a `width` x `height` photo. `zoom` 1 takes the whole
 * short side, larger values take a smaller square. `panX` / `panY` in -1..1
 * move the square inside the slack the zoom leaves (0 = centred); they never
 * move it outside the photo.
 */
export function cropRect(width: number, height: number, zoom = 1, panX = 0, panY = 0): CropRect {
  const short = Math.min(width, height)
  const side = Math.max(1, Math.floor(short / clamp(zoom, MIN_ZOOM, MAX_ZOOM)))
  const slackX = width - side
  const slackY = height - side
  const sx = Math.round((slackX / 2) * (1 + clamp(panX, -1, 1)))
  const sy = Math.round((slackY / 2) * (1 + clamp(panY, -1, 1)))
  return { sx: clamp(sx, 0, slackX), sy: clamp(sy, 0, slackY), side }
}

/** Output side: the crop itself when small, never above `maxSide`. Never upscales. */
export function outputSide(cropSide: number, maxSide = UPLOAD_MAX_SIDE): number {
  return Math.max(1, Math.min(Math.floor(cropSide), maxSide))
}

/** Crop and output size for a photo, or why it cannot be used. */
export function planCrop(
  width: number,
  height: number,
  options: { zoom?: number; panX?: number; panY?: number } = {},
): { ok: true; plan: CropPlan } | { ok: false; problem: CropProblem } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { ok: false, problem: 'invalid' }
  if (Math.min(width, height) < MIN_SOURCE_SIDE) return { ok: false, problem: 'too-small' }
  const crop = cropRect(width, height, options.zoom, options.panX, options.panY)
  return { ok: true, plan: { crop, outSide: outputSide(crop.side) } }
}

/** Next JPEG quality to try after `current`, or `null` when the steps are used up. */
export function nextQuality(current: number | null): number | null {
  if (current === null) return JPEG_QUALITY_STEPS[0] ?? null
  const index = JPEG_QUALITY_STEPS.indexOf(current)
  return index === -1 ? null : (JPEG_QUALITY_STEPS[index + 1] ?? null)
}

/** `true` when an encoded selfie may be uploaded. */
export function fitsUpload(byteLength: number): boolean {
  return byteLength > 0 && byteLength <= UPLOAD_MAX_BYTES
}
