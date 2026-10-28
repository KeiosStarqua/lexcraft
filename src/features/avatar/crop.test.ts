import { describe, expect, test } from 'bun:test'
import { JPEG_QUALITY_STEPS, MAX_ZOOM, UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE, cropRect, fitsUpload, nextQuality, outputSide, planCrop } from './crop'

describe('cropRect', () => {
  test('centres a square on a landscape photo', () => {
    expect(cropRect(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000 })
  })
  test('centres a square on a portrait photo', () => {
    expect(cropRect(3000, 4000)).toEqual({ sx: 0, sy: 500, side: 3000 })
  })
  test('a square photo is taken whole', () => {
    expect(cropRect(1000, 1000)).toEqual({ sx: 0, sy: 0, side: 1000 })
  })
  test('zoom shrinks the square and keeps it centred', () => {
    expect(cropRect(1000, 1000, 2)).toEqual({ sx: 250, sy: 250, side: 500 })
  })
  test('zoom is clamped to the slider range', () => {
    expect(cropRect(1000, 1000, 99).side).toBe(Math.floor(1000 / MAX_ZOOM))
    expect(cropRect(1000, 1000, 0.1).side).toBe(1000)
  })
  test('pan moves inside the slack and never outside the photo', () => {
    expect(cropRect(1000, 1000, 2, -1, 1)).toEqual({ sx: 0, sy: 500, side: 500 })
    expect(cropRect(1000, 1000, 2, 1, -1)).toEqual({ sx: 500, sy: 0, side: 500 })
    expect(cropRect(1000, 1000, 2, 50, -50)).toEqual({ sx: 500, sy: 0, side: 500 })
  })
  test('pan has no room on the short axis at zoom 1', () => {
    expect(cropRect(4000, 3000, 1, 0, 1).sy).toBe(0)
  })
  test('the square always fits in the photo', () => {
    for (const [w, h, z, px, py] of [[4032, 3024, 1.37, 0.4, -0.9], [333, 777, 2.9, 1, 1], [128, 4000, 1, -1, -1]] as const) {
      const { sx, sy, side } = cropRect(w, h, z, px, py)
      expect(sx).toBeGreaterThanOrEqual(0)
      expect(sy).toBeGreaterThanOrEqual(0)
      expect(sx + side).toBeLessThanOrEqual(w)
      expect(sy + side).toBeLessThanOrEqual(h)
    }
  })
})

describe('outputSide and planCrop', () => {
  test('a big photo is downsized to 768 px', () => {
    expect(outputSide(3000)).toBe(UPLOAD_MAX_SIDE)
    const planned = planCrop(4032, 3024)
    expect(planned.ok && planned.plan.outSide).toBe(768)
  })
  test('a small crop is never upscaled', () => {
    expect(outputSide(300)).toBe(300)
    const planned = planCrop(400, 300)
    expect(planned.ok && planned.plan.outSide).toBe(300)
  })
  test('zoom lowers the output side with the crop', () => {
    const planned = planCrop(1000, 1000, { zoom: 3 })
    expect(planned.ok && planned.plan.outSide).toBe(333)
  })
  test('too small and invalid photos are refused', () => {
    expect(planCrop(100, 2000)).toEqual({ ok: false, problem: 'too-small' })
    expect(planCrop(0, 500)).toEqual({ ok: false, problem: 'invalid' })
    expect(planCrop(Number.NaN, 500)).toEqual({ ok: false, problem: 'invalid' })
  })
})

describe('encoding limits', () => {
  test('quality steps go down once and then run out', () => {
    expect(nextQuality(null)).toBe(JPEG_QUALITY_STEPS[0] ?? null)
    const seen: number[] = []
    for (let q = nextQuality(null); q !== null; q = nextQuality(q)) seen.push(q)
    expect(seen).toEqual([...JPEG_QUALITY_STEPS])
    expect([...seen].sort((a, b) => b - a)).toEqual(seen)
    expect(nextQuality(0.123)).toBeNull()
  })
  test('the upload must be non-empty and within 2 MiB', () => {
    expect(fitsUpload(0)).toBe(false)
    expect(fitsUpload(1)).toBe(true)
    expect(fitsUpload(UPLOAD_MAX_BYTES)).toBe(true)
    expect(fitsUpload(UPLOAD_MAX_BYTES + 1)).toBe(false)
  })
  test('a 768 px JPEG at the first quality is far below the cap', () => {
    // Rough ceiling: 3 bytes per pixel uncompressed is still under 2 MiB, so even the worst case fits.
    expect(768 * 768 * 3).toBeLessThan(UPLOAD_MAX_BYTES)
  })
})
