import { describe, expect, test } from 'bun:test'
import { createGeminiStylizer } from '../gemini'
import { finalizeAvatar } from '../pipeline'
import { LOOK } from './helpers'
import { renderAvatarPng } from '../render'

/**
 * Contract check against the REAL Gemini API (research gate G2). It costs one
 * image (about US$0.04) and runs only when asked for explicitly:
 *
 *   AVATAR_LIVE_TEST=1 GEMINI_API_KEY=... bun test account/avatar/__tests__/gemini-live
 *
 * Without both variables every test here is skipped, so the default
 * `bun test` never touches the network. It sends a CARTOON, not a person's
 * photo: it checks the request is accepted and the answer parses and passes
 * the image pipeline, not how good the likeness is (that is gate G1).
 */

const key = process.env.GEMINI_API_KEY
const live = process.env.AVATAR_LIVE_TEST === '1' && key !== undefined && key !== ''

describe('Gemini contract (live)', () => {
  test.skipIf(!live)(
    'one call returns exactly one image that the pipeline turns into a 256 px WebP',
    async () => {
      const model = process.env.AVATAR_MODEL?.trim() || 'gemini-nano-banana-2.1'
      const stylizer = createGeminiStylizer({ apiKey: key as string, model })
      const source = await new Bun.Image(renderAvatarPng(LOOK, 512)).jpeg({ quality: 85 }).bytes()
      const started = Date.now()
      const output = await stylizer.stylize({ bytes: source, mime: 'image/jpeg' }, AbortSignal.timeout(45_000))
      const seconds = (Date.now() - started) / 1000
      const final = await finalizeAvatar(output.bytes)
      console.log(`gemini live: ${seconds.toFixed(1)} s, provider ${output.bytes.length} bytes, stored ${final.bytes.length} bytes`)
      expect(final.mime).toBe('image/webp')
      expect(final.bytes.length).toBeLessThanOrEqual(64 * 1024)
    },
    60_000,
  )
})
