/**
 * Unpadded base64url over bytes, strict on decode (alphabet, length and zero
 * trailing bits), so one byte string has exactly one spelling. Pure; no
 * platform encoder needed.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const LOOKUP: Readonly<Record<string, number>> = Object.fromEntries(
  Array.from(ALPHABET, (char, index) => [char, index]),
)

export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += ALPHABET.charAt(a >> 2)
    out += ALPHABET.charAt(((a & 3) << 4) | ((b ?? 0) >> 4))
    if (b !== undefined) out += ALPHABET.charAt(((b & 15) << 2) | ((c ?? 0) >> 6))
    if (c !== undefined) out += ALPHABET.charAt(c & 63)
  }
  return out
}

/** `null` for any text that is not canonical unpadded base64url. */
export function base64UrlToBytes(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null
  const values: number[] = []
  for (const char of text) {
    const value = LOOKUP[char]
    if (value === undefined) return null
    values.push(value)
  }
  const bytes: number[] = []
  for (let i = 0; i < values.length; i += 4) {
    const [a = 0, b = 0, c, d] = values.slice(i, i + 4)
    bytes.push((a << 2) | (b >> 4))
    if (c !== undefined) bytes.push(((b & 15) << 4) | (c >> 2))
    if (d !== undefined) bytes.push(((c as number) & 3) << 6 | d)
  }
  const out = new Uint8Array(bytes)
  // Reject non-canonical spellings: unused trailing bits must be zero.
  return bytesToBase64Url(out) === text ? out : null
}

/** ASCII text to bytes; `null` when any character is outside 0x00..0x7f. */
export function asciiToBytes(text: string): Uint8Array | null {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code > 0x7f) return null
    out[i] = code
  }
  return out
}

/** Bytes to ASCII text; `null` when any byte is above 0x7f. */
export function bytesToAscii(bytes: Uint8Array): string | null {
  let out = ''
  for (const byte of bytes) {
    if (byte > 0x7f) return null
    out += String.fromCharCode(byte)
  }
  return out
}
