import core from './001_core.sql' with { type: 'text' }
import matches from './010_matches.sql' with { type: 'text' }
import avatar from './020_avatar.sql' with { type: 'text' }

/**
 * Numbered migrations of the account service's own tables. Numbers are
 * reserved per unit (plan 3.4): `001` core (A1), `010` matches (F2),
 * `020` avatars (V1). A later unit adds its file and ONE line here.
 * Better Auth's tables are created separately by `getMigrations`.
 */
export interface Migration {
  readonly version: number
  readonly name: string
  readonly sql: string
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'core', sql: core },
  { version: 10, name: 'matches', sql: matches },
  { version: 20, name: 'avatar', sql: avatar },
]
