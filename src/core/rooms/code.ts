import type { Random } from '../tiles'
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, TOKEN_LENGTH } from './constants'

/**
 * Room code, token and id helpers. Randomness is injected. Tokens prove seat
 * ownership, so the server must inject a CSPRNG-backed `Random` in production
 * (the default `Math.random` is only for tests).
 */

const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const HEX = '0123456789abcdef'
const CODE_ATTEMPTS = 200

function pick(alphabet: string, random: Random): string {
  const index = Math.min(alphabet.length - 1, Math.floor(random() * alphabet.length))
  return alphabet.charAt(index)
}

function randomString(alphabet: string, length: number, random: Random): string {
  let out = ''
  for (let i = 0; i < length; i += 1) out += pick(alphabet, random)
  return out
}

/** A fresh code that `isTaken` does not know, or `null` if none was found. */
export function createRoomCode(random: Random, isTaken: (code: string) => boolean): string | null {
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    const code = randomString(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, random)
    if (!isTaken(code)) return code
  }
  return null
}

export function createToken(random: Random): string {
  return randomString(TOKEN_ALPHABET, TOKEN_LENGTH, random)
}

/** UUID-v4 shaped id. */
export function createRoomId(random: Random): string {
  const hex = randomString(HEX, 32, random).split('')
  hex[12] = '4'
  hex[16] = '89ab'.charAt(Math.floor(random() * 4))
  const s = hex.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

const CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`)

export function isRoomCode(text: string): boolean {
  return CODE_PATTERN.test(text)
}

/** Trims and upper-cases typed input; returns `null` when it cannot be a code. */
export function normalizeRoomCode(text: string): string | null {
  const code = text.trim().toUpperCase()
  return isRoomCode(code) ? code : null
}
