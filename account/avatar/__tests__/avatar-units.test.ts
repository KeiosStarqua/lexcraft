import { describe, expect, test } from 'bun:test'
import { ConfigError, DEFAULT_AVATAR_MODEL, loadConfig } from '../../config'
import { AUTH_SECRET } from '../../__tests__/helpers'
import { createFakeStylizer } from '../fake'
import { GEMINI_ENDPOINT, buildGeminiRequest, createGeminiStylizer, readGeminiImage } from '../gemini'
import { AvatarImageError, MAX_AVATAR_BYTES, finalizeAvatar, sniffImage } from '../pipeline'
import { selectStylizer } from '../provider'
import { encodePng, renderAvatarPng } from '../render'
import { STOCK_LOOKS, loadStockAvatars, stockIdFor } from '../stock'
import { STYLE_ID, STYLE_PROMPT } from '../style'
import { StylizeError } from '../stylizer'
import { readBoundedBytes } from '../upload'
import { LOOK, MARKER, providerJpeg, selfieWithMarker } from './helpers'

describe('style', () => {
  test('the house style is lexcraft-pub-v1 and the prompt is the V0 text', () => {
    expect(STYLE_ID).toBe('lexcraft-pub-v1')
    expect(STYLE_PROMPT.startsWith('Turn the person in the attached photo into a friendly cartoon avatar portrait.')).toBe(true)
    expect(STYLE_PROMPT).toContain('Do not copy any background')
    expect(STYLE_PROMPT).toContain('No text, letters, numbers or watermark')
  })
})

describe('sniffImage', () => {
  test('recognises JPEG, PNG and WebP by magic number only', () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(sniffImage(renderAvatarPng(LOOK, 16))).toBe('image/png')
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp')
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]))).toBeNull() // RIFF WAVE
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
})

describe('finalizeAvatar', () => {
  test('turns a 512 px JPEG, a 1024 px PNG and a WebP into a 256 px WebP under the cap', async () => {
    const jpeg = await providerJpeg(512)
    const png = renderAvatarPng(LOOK, 1024)
    const webp = await new Bun.Image(png).webp({ quality: 90 }).bytes()
    for (const source of [jpeg, png, webp]) {
      const out = await finalizeAvatar(source)
      expect(out.mime).toBe('image/webp')
      expect(out.bytes.length).toBeLessThanOrEqual(MAX_AVATAR_BYTES)
      expect(await new Bun.Image(out.bytes).metadata()).toMatchObject({ format: 'webp', width: 256, height: 256 })
    }
  })

  test('refuses what is not a usable provider image, with no image data in the error', async () => {
    const expectDetail = async (bytes: Uint8Array, detail: AvatarImageError['detail']) => {
      const error = await finalizeAvatar(bytes).then(
        () => null,
        (e: unknown) => e,
      )
      expect(error).toBeInstanceOf(AvatarImageError)
      expect((error as AvatarImageError).detail).toBe(detail)
      expect(String((error as Error).message)).not.toContain(new TextDecoder().decode(MARKER))
    }
    await expectDetail(new Uint8Array(), 'size')
    await expectDetail(new Uint8Array(5 * 1024 * 1024).fill(1), 'size')
    await expectDetail(new TextEncoder().encode('not an image at all'), 'type')
    await expectDetail(selfieWithMarker(), 'decode') // magic ok, body is junk
    await expectDetail(renderAvatarPng(LOOK, 64), 'shape') // too small
    const wide = encodePng(new Uint8Array(512 * 300 * 4).fill(255), 512, 300)
    await expectDetail(wide, 'shape') // not square
  })
})

describe('procedural avatars', () => {
  test('rendering is deterministic and stock avatars have stable, distinct ids', async () => {
    expect(renderAvatarPng(LOOK, 64)).toEqual(renderAvatarPng(LOOK, 64))
    const stock = await loadStockAvatars()
    expect(stock).toHaveLength(STOCK_LOOKS.length)
    expect(new Set(stock.map((s) => s.id)).size).toBe(stock.length)
    expect(stock[0]?.id).toBe(await stockIdFor(0))
    for (const s of stock) {
      expect(s.bytes.length).toBeLessThan(MAX_AVATAR_BYTES)
      expect(await new Bun.Image(s.bytes).metadata()).toMatchObject({ format: 'webp', width: 256, height: 256 })
    }
  })

  test('the fake stylizer makes a pipeline-ready image from the selfie digest and keeps nothing', async () => {
    const fake = createFakeStylizer()
    const a = await fake.stylize({ bytes: selfieWithMarker(), mime: 'image/jpeg' }, new AbortController().signal)
    const b = await fake.stylize({ bytes: selfieWithMarker(), mime: 'image/jpeg' }, new AbortController().signal)
    expect(a.bytes).toEqual(b.bytes)
    expect((await finalizeAvatar(a.bytes)).mime).toBe('image/webp')
  })
})

describe('readBoundedBytes', () => {
  const request = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request('http://x.test/a', { method: 'POST', body, headers })

  test('reads a body within the limit', async () => {
    const result = await readBoundedBytes(request(new Uint8Array([1, 2, 3])), 10)
    expect(result.ok && Array.from(result.bytes)).toEqual([1, 2, 3])
  })

  test('refuses by declared length, by streamed length, and an empty body', async () => {
    const declared = await readBoundedBytes(request(new Uint8Array(20)), 10)
    expect(!declared.ok && declared.response.status).toBe(413)

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8))
        controller.enqueue(new Uint8Array(8))
        controller.close()
      },
    })
    const streamed = await readBoundedBytes(new Request('http://x.test/a', { method: 'POST', body: stream, duplex: 'half' } as RequestInit), 10)
    expect(!streamed.ok && streamed.response.status).toBe(413)

    const empty = await readBoundedBytes(request(new Uint8Array(0)), 10)
    expect(!empty.ok && empty.response.status).toBe(400)
  })
})

describe('Gemini adapter (fake fetch, no network)', () => {
  const secretKey = 'AIza-test-key-must-not-leak'
  const input = { bytes: selfieWithMarker(64), mime: 'image/jpeg' as const }
  const imageAnswer = (data: Uint8Array) => ({ steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/jpeg', data: Buffer.from(data).toString('base64') }] }] })

  function stylizerWith(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
    const seen: Array<{ url: string; init: RequestInit }> = []
    const fake = (async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return handler(url, init)
    }) as unknown as typeof fetch
    return { stylizer: createGeminiStylizer({ apiKey: secretKey, model: DEFAULT_AVATAR_MODEL, fetch: fake }), seen }
  }

  test('sends one call: model, store:false, the style prompt, the selfie, the key in a header only', async () => {
    const jpeg = await providerJpeg()
    const { stylizer, seen } = stylizerWith(() => Response.json(imageAnswer(jpeg)))
    const out = await stylizer.stylize(input, new AbortController().signal)
    expect(out.bytes).toEqual(jpeg)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.url).toBe(GEMINI_ENDPOINT)
    const headers = seen[0]?.init.headers as Record<string, string>
    expect(headers['x-goog-api-key']).toBe(secretKey)
    const body = JSON.parse(seen[0]?.init.body as string)
    expect(body).toMatchObject({ model: 'gemini-nano-banana-2.1', store: false, response_format: { aspect_ratio: '1:1', image_size: '1K' } })
    expect(body.input[0]).toEqual({ type: 'text', text: STYLE_PROMPT })
    expect(body.input[1]).toMatchObject({ type: 'image', mime_type: 'image/jpeg', data: Buffer.from(input.bytes).toString('base64') })
    expect(JSON.stringify(body)).not.toContain(secretKey)
    expect(buildGeminiRequest('m', input).store).toBe(false)
  })

  test('fails closed: HTTP error, no image, two images, bad JSON, network error, abort', async () => {
    const reasonOf = async (stylizer: ReturnType<typeof stylizerWith>['stylizer'], signal = new AbortController().signal) => {
      const error = await stylizer.stylize(input, signal).then(
        () => null,
        (e: unknown) => e,
      )
      expect(error).toBeInstanceOf(StylizeError)
      // Neither the key, the selfie nor provider text may be in the message.
      expect((error as Error).message).not.toContain(secretKey)
      expect((error as Error).message).not.toContain('SELFIE')
      return error as StylizeError
    }
    const http = await reasonOf(stylizerWith(() => new Response(`quota ${secretKey} SELFIE`, { status: 429 })).stylizer)
    expect([http.reason, http.status]).toEqual(['http', 429])
    expect((await reasonOf(stylizerWith(() => Response.json({ steps: [] })).stylizer)).reason).toBe('blocked')
    const jpeg = await providerJpeg(256)
    const two = { steps: [imageAnswer(jpeg), imageAnswer(jpeg)] }
    expect((await reasonOf(stylizerWith(() => Response.json(two)).stylizer)).reason).toBe('bad-response')
    expect((await reasonOf(stylizerWith(() => new Response('not json')).stylizer)).reason).toBe('bad-response')
    expect(
      (
        await reasonOf(
          stylizerWith(() => {
            throw new TypeError(`connect failed for ${secretKey}`)
          }).stylizer,
        )
      ).reason,
    ).toBe('network')
    const aborted = new AbortController()
    aborted.abort()
    expect((await reasonOf(stylizerWith(() => Promise.reject(new Error('aborted'))).stylizer, aborted.signal)).reason).toBe('timeout')
  })

  test('readGeminiImage finds the image block wherever the answer nests it', () => {
    expect(readGeminiImage({ outputs: [{ type: 'image', data: Buffer.from([1, 2, 3]).toString('base64') }] })).toEqual(new Uint8Array([1, 2, 3]))
    expect(() => readGeminiImage({ steps: [{ type: 'text', text: 'I cannot do that' }] })).toThrow(StylizeError)
  })
})

describe('provider selection and config', () => {
  const silent = () => {}
  const base = { avatarModel: DEFAULT_AVATAR_MODEL }

  test('off by default; gemini needs a key; an injected stylizer wins; null forces off', () => {
    expect(loadConfig({ BETTER_AUTH_SECRET: AUTH_SECRET }).avatarProvider).toBe('off')
    expect(selectStylizer({ ...base, avatarProvider: 'off', geminiApiKey: 'k' }, {}, silent)).toBeNull()
    expect(selectStylizer({ ...base, avatarProvider: 'gemini', geminiApiKey: null }, {}, silent)).toBeNull()
    expect(selectStylizer({ ...base, avatarProvider: 'gemini', geminiApiKey: 'k' }, {}, silent)?.name).toBe('gemini')
    expect(selectStylizer({ ...base, avatarProvider: 'fake', geminiApiKey: null }, {}, silent)?.name).toBe('fake')
    const injected = createFakeStylizer()
    expect(selectStylizer({ ...base, avatarProvider: 'off', geminiApiKey: null }, { stylizer: injected }, silent)).toBe(injected)
    expect(selectStylizer({ ...base, avatarProvider: 'gemini', geminiApiKey: 'k' }, { stylizer: null }, silent)).toBeNull()
  })

  test('AVATAR_MODEL is configurable; fake is refused outside dev', () => {
    const prod = { BETTER_AUTH_SECRET: AUTH_SECRET }
    expect(loadConfig(prod).avatarModel).toBe('gemini-nano-banana-2.1')
    expect(loadConfig({ ...prod, AVATAR_MODEL: 'gemini-3.1-flash-image' }).avatarModel).toBe('gemini-3.1-flash-image')
    expect(() => loadConfig({ ...prod, AVATAR_PROVIDER: 'fake' })).toThrow(ConfigError)
    expect(loadConfig({ LEXCRAFT_DEV: '1', AVATAR_PROVIDER: 'fake' }).avatarProvider).toBe('fake')
  })
})
