import { isPackId, type PackId } from './pack-id'
import { errResult, okResult, type Result } from './result'

export const SNAPSHOT_FORMAT = 'lexcraft.session'
export const SNAPSHOT_VERSION = 1

/**
 * Session snapshot v1 (resume / debug / replay). `setup` is also inside
 * `state` (the pack's `serialize` output is self-contained); the pack-neutral
 * copy lets tools read it without knowing the pack.
 */
export interface SessionSnapshot {
  readonly format: typeof SNAPSHOT_FORMAT
  readonly version: typeof SNAPSHOT_VERSION
  readonly pack: PackId
  readonly setup: unknown
  readonly state: unknown
}

/** Checks the pack-neutral header of a snapshot (JSON text or parsed value). Never throws. */
export function parseSnapshotHeader(input: unknown): Result<SessionSnapshot> {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input)
    } catch {
      return errResult('Snapshot is not valid JSON')
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return errResult('Snapshot must be a JSON object')
  }
  const { format, version, pack, setup, state } = value as Record<string, unknown>
  if (format !== SNAPSHOT_FORMAT) return errResult('Not a Lexcraft session snapshot')
  if (version !== SNAPSHOT_VERSION) return errResult(`Unsupported snapshot version: ${String(version)}`)
  if (!isPackId(pack)) return errResult(`Unknown pack: ${String(pack)}`)
  if (typeof setup !== 'object' || setup === null) return errResult('Snapshot has no setup')
  if (typeof state !== 'object' || state === null) return errResult('Snapshot has no state')
  return okResult({ format: SNAPSHOT_FORMAT, version: SNAPSHOT_VERSION, pack, setup, state })
}
