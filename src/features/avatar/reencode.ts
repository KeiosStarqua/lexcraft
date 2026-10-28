import { PICK_MAX_BYTES, fitsUpload, nextQuality, planCrop, type CropPlan } from './crop'

/**
 * Browser side of the selfie path: decode the picked file, draw the chosen
 * square onto a canvas and re-encode it as JPEG. Drawing through a canvas drops
 * EXIF (location, camera) and applies the photo's orientation, so what leaves
 * the device is plain pixels. All sizes come from `crop.ts`.
 */

export type PhotoProblem = 'not-image' | 'too-big' | 'too-small' | 'decode' | 'encode'

export interface LoadedPhoto {
  readonly image: HTMLImageElement
  readonly width: number
  readonly height: number
  /** Releases the object URL. */
  dispose(): void
}

export type LoadResult = { readonly ok: true; readonly photo: LoadedPhoto } | { readonly ok: false; readonly problem: PhotoProblem }

/** Checks the file cheaply, then decodes it. Never throws. */
export async function loadPhoto(file: File): Promise<LoadResult> {
  if (!file.type.startsWith('image/')) return { ok: false, problem: 'not-image' }
  if (file.size > PICK_MAX_BYTES) return { ok: false, problem: 'too-big' }
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  try {
    await image.decode()
  } catch {
    URL.revokeObjectURL(url)
    return { ok: false, problem: 'decode' }
  }
  const width = image.naturalWidth
  const height = image.naturalHeight
  if (!planCrop(width, height).ok) {
    URL.revokeObjectURL(url)
    return { ok: false, problem: width > 0 && height > 0 ? 'too-small' : 'decode' }
  }
  return { ok: true, photo: { image, width, height, dispose: () => URL.revokeObjectURL(url) } }
}

/** Draws the planned square into `canvas` at `side` x `side` pixels, on white. */
export function drawCrop(canvas: HTMLCanvasElement, photo: LoadedPhoto, plan: CropPlan, side: number): void {
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')
  if (context === null) return
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, side, side)
  context.imageSmoothingQuality = 'high'
  const { sx, sy, side: cropSide } = plan.crop
  context.drawImage(photo.image, sx, sy, cropSide, cropSide, 0, 0, side, side)
}

const toBlob = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))

/** The JPEG to upload: the planned square, at most 768 px, under the 2 MiB cap; `null` if no quality step fits. */
export async function encodeSelfie(photo: LoadedPhoto, plan: CropPlan): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  drawCrop(canvas, photo, plan, plan.outSide)
  for (let quality = nextQuality(null); quality !== null; quality = nextQuality(quality)) {
    const blob = await toBlob(canvas, quality)
    if (blob !== null && blob.type === 'image/jpeg' && fitsUpload(blob.size)) return blob
  }
  return null
}
