import type { ServiceConfig } from '../config'
import type { Logger } from '../logger'
import { createFakeStylizer } from './fake'
import { createGeminiStylizer } from './gemini'
import type { AvatarStylizer } from './stylizer'

/** Test and wiring overrides for the avatar service (all optional). */
export interface AvatarOverrides {
  /** An injected stylizer wins over the configured provider; `null` forces generation off. */
  readonly stylizer?: AvatarStylizer | null
  /** Used by the Gemini adapter; tests pass a fake `fetch`. */
  readonly fetch?: typeof fetch
  readonly timeoutMs?: number
  readonly sweepIntervalMs?: number
  readonly stuckAfterMs?: number
  readonly randomBytes?: (length: number) => Uint8Array
}

/**
 * Picks the provider adapter from `AVATAR_PROVIDER`. Never throws on missing
 * optional env: `gemini` without a key degrades to generation off (stock
 * avatars still work), like every other optional secret of this service.
 */
export function selectStylizer(
  config: Pick<ServiceConfig, 'avatarProvider' | 'avatarModel' | 'geminiApiKey'>,
  overrides: AvatarOverrides,
  logger: Logger,
): AvatarStylizer | null {
  if (overrides.stylizer !== undefined) return overrides.stylizer
  switch (config.avatarProvider) {
    case 'off':
      return null
    case 'fake':
      return createFakeStylizer({ delayMs: 1500 })
    case 'gemini':
      if (config.geminiApiKey === null) {
        logger('config.avatar-key-missing', {})
        return null
      }
      return createGeminiStylizer({ apiKey: config.geminiApiKey, model: config.avatarModel, fetch: overrides.fetch })
  }
}
