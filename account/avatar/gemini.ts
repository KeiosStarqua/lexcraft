import { STYLE_PROMPT } from './style'
import { StylizeError, type AvatarStylizer, type StylizeInput, type StylizeOutput } from './stylizer'

/**
 * Gemini adapter (research `docs/research/2026-10-28-avatar-provider.md`
 * sections 8, 10). Plain `fetch`, no SDK. One call per avatar and NEVER a
 * retry (a failed call may still bill). `store: false` keeps Google from
 * holding the call in its interaction store; the abuse-monitoring copy
 * (about 55 days) is disclosed in the consent text.
 *
 * Privacy: the API key and the selfie never reach a log or an error message.
 * Errors carry a reason and, for HTTP failures, only the status code. The
 * provider's own error text is dropped.
 *
 * The response JSON path was not exercised when this was written (V0 had no
 * key), so the reader is deliberately tolerant: it collects every image block
 * (`type: "image"` with base64 `data`) anywhere in the answer and demands
 * exactly one. The live contract test confirms the shape (gate G2).
 */

export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions'
export const DEFAULT_GEMINI_MODEL = 'gemini-nano-banana-2.1'
/** Provider answers above this are refused before parsing (a 1K JPEG is far smaller). */
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024

export interface GeminiOptions {
  readonly apiKey: string
  readonly model: string
  /** Tests inject a fake; defaults to the global `fetch`. */
  readonly fetch?: typeof fetch
  readonly endpoint?: string
}

export function buildGeminiRequest(model: string, input: StylizeInput): Record<string, unknown> {
  return {
    model,
    store: false,
    input: [
      { type: 'text', text: STYLE_PROMPT },
      { type: 'image', mime_type: input.mime, data: Buffer.from(input.bytes).toString('base64') },
    ],
    response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '1:1', image_size: '1K' },
    generation_config: { thinking_level: 'minimal' },
  }
}

interface ImageBlock {
  readonly data: string
}

function collectImages(node: unknown, found: ImageBlock[], depth = 0): void {
  if (depth > 8 || node === null || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) collectImages(item, found, depth + 1)
    return
  }
  const record = node as Record<string, unknown>
  if (record.type === 'image' && typeof record.data === 'string' && record.data !== '') {
    found.push({ data: record.data })
    return
  }
  for (const value of Object.values(record)) collectImages(value, found, depth + 1)
}

/** The one image of a Gemini answer, or a `StylizeError`. */
export function readGeminiImage(body: unknown): Uint8Array {
  const found: ImageBlock[] = []
  collectImages(body, found)
  if (found.length !== 1) throw new StylizeError(found.length === 0 ? 'blocked' : 'bad-response')
  const bytes = Buffer.from((found[0] as ImageBlock).data, 'base64')
  if (bytes.length === 0) throw new StylizeError('bad-response')
  return new Uint8Array(bytes)
}

export function createGeminiStylizer(options: GeminiOptions): AvatarStylizer {
  const doFetch = options.fetch ?? fetch
  const endpoint = options.endpoint ?? GEMINI_ENDPOINT
  return {
    name: 'gemini',
    async stylize(input: StylizeInput, signal: AbortSignal): Promise<StylizeOutput> {
      let response: Response
      try {
        response = await doFetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
          body: JSON.stringify(buildGeminiRequest(options.model, input)),
          signal,
        })
      } catch {
        throw new StylizeError(signal.aborted ? 'timeout' : 'network')
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new StylizeError('http', response.status)
      }
      const declared = Number(response.headers.get('content-length') ?? 0)
      if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
        await response.body?.cancel().catch(() => {})
        throw new StylizeError('bad-response', response.status)
      }
      let text: string
      try {
        text = await response.text()
      } catch {
        throw new StylizeError(signal.aborted ? 'timeout' : 'network')
      }
      if (text.length > MAX_RESPONSE_BYTES * 2) throw new StylizeError('bad-response', response.status)
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new StylizeError('bad-response', response.status)
      }
      return { bytes: readGeminiImage(parsed) }
    },
  }
}
