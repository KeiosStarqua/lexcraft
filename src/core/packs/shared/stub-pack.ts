import type { PackId } from '../../schema/pack-id'
import { errResult, type Result } from '../../schema/result'
import type { MoveError } from '../../schema/events'
import type { SessionEnvelope, SessionSetup } from '../../schema/session'
import type { HasPackEnv, PackCapabilities, RulePack } from '../types'

const NOT_IMPLEMENTED = 'not implemented'

/**
 * A registered pack with no rules yet. It fails `validateSetup` with "not
 * implemented", so a stub can never start a game; the real pack replaces the
 * file that calls this (Unit B for Crossword, Unit C for Scrabble-like).
 */
export function createStubPack(
  id: PackId,
  capabilities: PackCapabilities,
  turnFlow: 'sequential' | 'free',
): RulePack<Record<string, never>, HasPackEnv, never> {
  const error: MoveError = { code: 'not-implemented', message: `${capabilities.label} is ${NOT_IMPLEMENTED}` }
  return {
    id,
    version: 0,
    capabilities,
    turnFlow,
    defaultConfig: () => ({}),
    parseConfig: (): Result<Record<string, never>> => ({ ok: true, value: {} }),
    validateSetup: () => [`${capabilities.label} is ${NOT_IMPLEMENTED}`],
    dictionaryNeeds: (_config, setup: SessionSetup) => ({ mode: 'none', languages: setup.languages }),
    createState: () => {
      throw new Error(`${capabilities.label} is ${NOT_IMPLEMENTED}`)
    },
    validateMove: () => ({ ok: false, error }),
    applyMove: () => ({ ok: false, error }),
    scoreMove: () => null,
    legalMoveKinds: () => [],
    isFinished: (s: SessionEnvelope<HasPackEnv>) => s.status === 'finished',
    serialize: () => {
      throw new Error(`${capabilities.label} is ${NOT_IMPLEMENTED}`)
    },
    deserialize: () => errResult(`${capabilities.label} is ${NOT_IMPLEMENTED}`),
  }
}
