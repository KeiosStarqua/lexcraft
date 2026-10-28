import { Database } from 'bun:sqlite'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Migration } from './migrations'

/**
 * SQLite through `bun:sqlite` (plan 3.4): one writer process, WAL, foreign
 * keys on. Own tables come from numbered migrations; Better Auth's tables are
 * created before them by `getMigrations` (see `auth.ts`).
 */

export const DB_FILE = 'account.db'
export const BACKUP_DIR = 'backups'
export const BACKUPS_KEPT = 14

export function openDatabase(file: string): Database {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new Database(file, { create: true })
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA synchronous = NORMAL')
  return db
}

/** Applies every migration not yet recorded, in version order, each in its own transaction. Returns the versions applied. */
export function runMigrations(db: Database, migrations: readonly Migration[]): number[] {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)',
  )
  const sorted = [...migrations].sort((a, b) => a.version - b.version)
  for (let i = 1; i < sorted.length; i++) {
    if ((sorted[i] as Migration).version === (sorted[i - 1] as Migration).version) {
      throw new Error(`Duplicate migration version ${(sorted[i] as Migration).version}`)
    }
  }
  const done = new Set(
    db
      .query<{ version: number }, []>('SELECT version FROM schema_migrations')
      .all()
      .map((row) => row.version),
  )
  const applied: number[] = []
  for (const migration of sorted) {
    if (done.has(migration.version)) continue
    db.transaction(() => {
      db.exec(migration.sql)
      db.query('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        Date.now(),
      )
    })()
    applied.push(migration.version)
  }
  return applied
}

// --------------------------------------------------------------- snapshots

const SNAPSHOT_PATTERN = /^account-\d{8}T\d{9}Z\.db$/

const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:.]/g, '')

export interface Snapshotter {
  /** Writes one `VACUUM INTO` copy and prunes old ones. Returns the file path. */
  run(): string
  /** Snapshot files, newest first. */
  list(): string[]
}

export function createSnapshotter(db: Database, dir: string, now: () => number = Date.now, keep = BACKUPS_KEPT): Snapshotter {
  const list = (): string[] => {
    try {
      return readdirSync(dir)
        .filter((name) => SNAPSHOT_PATTERN.test(name))
        .sort()
        .reverse()
        .map((name) => join(dir, name))
    } catch {
      return []
    }
  }
  return {
    list,
    run() {
      mkdirSync(dir, { recursive: true })
      const target = join(dir, `account-${stamp(now())}.db`)
      const partial = `${target}.partial`
      rmSync(partial, { force: true })
      rmSync(target, { force: true })
      db.query('VACUUM INTO ?').run(partial)
      renameSync(partial, target)
      for (const old of list().slice(keep)) rmSync(old, { force: true })
      return target
    },
  }
}

/** Age in ms of the newest snapshot, or `null` when there is none. */
export function newestSnapshotAge(snapshots: Snapshotter, now: number): number | null {
  const newest = snapshots.list()[0]
  if (!newest) return null
  try {
    return now - statSync(newest).mtimeMs
  } catch {
    return null
  }
}
