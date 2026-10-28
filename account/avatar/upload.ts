import { errorResponse } from '../http'

/**
 * Bounded reading of the selfie body. The selfie lives only in memory, for
 * the length of one request and one provider call: it is never logged,
 * written to a file or put in a database row.
 */

/** The browser downsizes to at most 768 px and re-encodes (plan 4.3); this is a generous ceiling. */
export const MAX_SELFIE_BYTES = 2 * 1024 * 1024

export type BytesResult = { ok: true; bytes: Uint8Array } | { ok: false; response: Response }

export async function readBoundedBytes(req: Request, maxBytes = MAX_SELFIE_BYTES): Promise<BytesResult> {
  const tooLarge = (): BytesResult => ({ ok: false, response: errorResponse('payload-too-large', 'The photo is too large', 413) })
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge()
  if (!req.body) return { ok: false, response: errorResponse('bad-request', 'No photo was sent', 400) }

  const chunks: Uint8Array[] = []
  let total = 0
  const reader = req.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        return tooLarge()
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, response: errorResponse('bad-request', 'The photo could not be read', 400) }
  }
  if (total === 0) return { ok: false, response: errorResponse('bad-request', 'No photo was sent', 400) }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return { ok: true, bytes }
}
