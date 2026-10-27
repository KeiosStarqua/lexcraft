/**
 * Table QR kit for the temporary demo rooms (plan R5).
 *
 *   bun scripts/table-qr.ts <venue> <table...> [--origin https://host]
 *
 * Writes qr/<venue>-<table>.svg (not committed) and prints the encoded URL
 * `<origin>/rooms?venue=<venue>&table=<table>` for each table.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'

export const DEFAULT_ORIGIN = 'https://lexcraft.openfarmgroup.com'
const VENUE_RE = /^[a-z0-9-]{1,32}$/
const TABLE_RE = /^[A-Za-z0-9-]{1,8}$/

export class UsageError extends Error {}

export function tableUrl(origin: string, venue: string, table: string): string {
  if (!VENUE_RE.test(venue)) {
    throw new UsageError(`Invalid venue "${venue}": use 1-32 characters from a-z, 0-9 and "-".`)
  }
  if (!TABLE_RE.test(table)) {
    throw new UsageError(`Invalid table "${table}": use 1-8 characters from A-Z, a-z, 0-9 and "-".`)
  }
  return `${origin.replace(/\/+$/, '')}/rooms?venue=${venue}&table=${table}`
}

/** Scalable SVG (viewBox only) with a 4-module quiet zone, error correction M. */
export function qrSvg(url: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  return qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true })
}

export function parseArgs(argv: string[]): { origin: string; venue: string; tables: string[] } {
  const rest: string[] = []
  let origin = DEFAULT_ORIGIN
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--origin') {
      const value = argv[++i]
      if (!value || !/^https?:\/\/[^/\s]+\/?$/.test(value)) {
        throw new UsageError('--origin needs an origin such as https://lexcraft.openfarmgroup.com')
      }
      origin = value
    } else if (arg.startsWith('--')) {
      throw new UsageError(`Unknown option ${arg}`)
    } else {
      rest.push(arg)
    }
  }
  const [venue, ...tables] = rest
  if (!venue || tables.length === 0) {
    throw new UsageError('Usage: bun scripts/table-qr.ts <venue> <table...> [--origin https://host]')
  }
  return { origin, venue, tables: [...new Set(tables)] }
}

function main(): void {
  try {
    const { origin, venue, tables } = parseArgs(process.argv.slice(2))
    // Validate every label before writing anything.
    const jobs = tables.map((table) => ({ table, url: tableUrl(origin, venue, table) }))
    const outDir = join(import.meta.dir, '..', 'qr')
    mkdirSync(outDir, { recursive: true })
    for (const { table, url } of jobs) {
      const file = join(outDir, `${venue}-${table}.svg`)
      writeFileSync(file, qrSvg(url))
      console.log(`${url}\n  -> qr/${venue}-${table}.svg`)
    }
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.message)
      process.exit(1)
    }
    throw error
  }
}

if (import.meta.main) main()
