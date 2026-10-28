import { deflateSync } from 'node:zlib'

/**
 * Procedural cartoon avatars: flat colours, dark outlines, a warm pub
 * palette. Used for the stock avatars (always available, no provider) and by
 * the dev-only fake stylizer. Pure and deterministic: the same `AvatarLook`
 * always gives the same pixels. No dependency, no I/O.
 */

export type HairStyle = 'short' | 'long' | 'bald' | 'cap'

export interface AvatarLook {
  readonly background: string
  readonly skin: string
  readonly hair: string
  readonly shirt: string
  readonly hairStyle: HairStyle
}

type Rgb = readonly [number, number, number]

const OUTLINE: Rgb = [0x4a, 0x2c, 0x1a]
const WHITE: Rgb = [0xff, 0xff, 0xff]
const MOUTH: Rgb = [0x7a, 0x2e, 0x24]

function parseColor(hex: string): Rgb {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

/** Coordinates are fractions of the image side (0..1), so one design fits any size. */
interface Ellipse {
  readonly cx: number
  readonly cy: number
  readonly rx: number
  readonly ry: number
}

const inside = (e: Ellipse, x: number, y: number, grow = 0): boolean => {
  const dx = (x - e.cx) / (e.rx + grow)
  const dy = (y - e.cy) / (e.ry + grow)
  return dx * dx + dy * dy <= 1
}

const HEAD: Ellipse = { cx: 0.5, cy: 0.44, rx: 0.2, ry: 0.235 }
const BODY: Ellipse = { cx: 0.5, cy: 1.02, rx: 0.36, ry: 0.3 }
const EYE_L: Ellipse = { cx: 0.42, cy: 0.45, rx: 0.028, ry: 0.04 }
const EYE_R: Ellipse = { cx: 0.58, cy: 0.45, rx: 0.028, ry: 0.04 }
const GLINT_L: Ellipse = { cx: 0.412, cy: 0.435, rx: 0.011, ry: 0.014 }
const GLINT_R: Ellipse = { cx: 0.572, cy: 0.435, rx: 0.011, ry: 0.014 }
const SMILE: Ellipse = { cx: 0.5, cy: 0.54, rx: 0.075, ry: 0.05 }
/** Hair behind the head (long) and the cap of hair on top of it. */
const HAIR_BACK: Ellipse = { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.3 }
const HAIR_TOP: Ellipse = { cx: 0.5, cy: 0.36, rx: 0.215, ry: 0.19 }
const OUTLINE_WIDTH = 0.012
const SAMPLES = 2

interface Painter {
  readonly bg: Rgb
  readonly skin: Rgb
  readonly hair: Rgb
  readonly shirt: Rgb
  readonly style: HairStyle
}

/** Colour of one sample point; painter's algorithm, back to front. */
function shade(p: Painter, x: number, y: number): Rgb {
  let color: Rgb = p.bg
  const layer = (e: Ellipse, fill: Rgb, clip?: (px: number, py: number) => boolean): void => {
    if (clip && !clip(x, y)) return
    if (inside(e, x, y, OUTLINE_WIDTH)) color = OUTLINE
    if (inside(e, x, y)) color = fill
  }

  if (p.style === 'long') layer(HAIR_BACK, p.hair, (_px, py) => py < 0.82)
  layer(BODY, p.shirt)
  // Neck: a skin-coloured block between head and shoulders.
  if (x > 0.44 && x < 0.56 && y > 0.6 && y < 0.78) color = x < 0.447 || x > 0.553 ? OUTLINE : p.skin
  layer(HEAD, p.skin)
  if (p.style !== 'bald') {
    const limit = (px: number): number => (p.style === 'cap' ? 0.4 : 0.37 - Math.abs(px - 0.5) * 0.25)
    layer(HAIR_TOP, p.hair, (px, py) => py < limit(px) && inside(HEAD, px, py, 0.02))
    if (p.style === 'cap' && x > 0.27 && x < 0.73 && y > 0.385 && y < 0.415) {
      // The brim: a flat bar across the forehead.
      color = x < 0.275 || x > 0.725 || y < 0.39 || y > 0.41 ? OUTLINE : p.hair
    }
  }
  if (inside(EYE_L, x, y) || inside(EYE_R, x, y)) color = OUTLINE
  if (inside(GLINT_L, x, y) || inside(GLINT_R, x, y)) color = WHITE
  // Smile: the lower rim of an ellipse, a thin arc.
  if (y > 0.545 && inside(SMILE, x, y, 0.006) && !inside(SMILE, x, y, -0.006)) color = MOUTH
  return color
}

/** `size` x `size` RGBA pixels (alpha always 255), anti-aliased by a small supersample grid. */
export function renderAvatarPixels(look: AvatarLook, size: number): Uint8Array {
  const painter: Painter = {
    bg: parseColor(look.background),
    skin: parseColor(look.skin),
    hair: parseColor(look.hair),
    shirt: parseColor(look.shirt),
    style: look.hairStyle,
  }
  const pixels = new Uint8Array(size * size * 4)
  const step = 1 / (size * SAMPLES)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const c = shade(painter, (px * SAMPLES + sx + 0.5) * step, (py * SAMPLES + sy + 0.5) * step)
          r += c[0]
          g += c[1]
          b += c[2]
        }
      }
      const n = SAMPLES * SAMPLES
      const o = (py * size + px) * 4
      pixels[o] = Math.round(r / n)
      pixels[o + 1] = Math.round(g / n)
      pixels[o + 2] = Math.round(b / n)
      pixels[o + 3] = 255
    }
  }
  return pixels
}

// ------------------------------------------------------------------ PNG

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, Bun.hash.crc32(out.subarray(4, 8 + data.length)) >>> 0)
  return out
}

/** Minimal 8-bit RGBA PNG encoder (one IDAT, filter 0). */
export function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4
  const raw = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export const renderAvatarPng = (look: AvatarLook, size: number): Uint8Array => encodePng(renderAvatarPixels(look, size), size, size)
