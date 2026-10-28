import { errResult, okResult, type Result } from '../schema/result'
import { parseSnapshotHeader, SNAPSHOT_FORMAT, SNAPSHOT_VERSION, type SessionSnapshot } from '../schema/snapshot'
import type { PackId } from '../schema/pack-id'
import { PACK_IDS } from '../schema/pack-id'
import type { PackEnv, SessionEnvelope } from '../schema/session'
import { crosswordPack } from './crossword'
import { lexcraftPack } from './lexcraft'
import { scrabbleLikePack } from './scrabble-like'
import type { AnyRulePack } from './types'

const PACKS: Readonly<Record<PackId, AnyRulePack>> = {
  lexcraft: lexcraftPack,
  crossword: crosswordPack,
  'scrabble-like': scrabbleLikePack,
}

/** The pack registered under `id`. */
export function getRulePack(id: PackId): AnyRulePack {
  return PACKS[id]
}

/** Every registered pack, in `PACK_IDS` order. */
export function listRulePacks(): AnyRulePack[] {
  return PACK_IDS.map((id) => PACKS[id])
}

/** Session snapshot v1 of any session: the pack-neutral header plus the pack's `serialize` output. */
export function toSessionSnapshot(state: SessionEnvelope<unknown>): SessionSnapshot {
  const pack = getRulePack(state.setup.pack)
  const serialized = pack.serialize(state) as { setup: unknown }
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    pack: pack.id,
    setup: serialized.setup,
    state: serialized,
  }
}

/** Restores a session from snapshot v1 (JSON text or value). Unknown packs and bad data are rejected, never thrown. */
export function fromSessionSnapshot(
  input: unknown,
  env: PackEnv,
): Result<{ pack: AnyRulePack; state: SessionEnvelope<unknown> }> {
  const header = parseSnapshotHeader(input)
  if (!header.ok) return header
  const pack = getRulePack(header.value.pack)
  const restored = pack.deserialize(header.value.state, env)
  if (!restored.ok) return errResult(restored.error)
  return okResult({ pack, state: restored.value })
}
