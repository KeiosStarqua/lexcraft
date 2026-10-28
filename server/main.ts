import { ConfigError, loadConfig } from './config'
import { createDictionaryStore, createFsWordListSource } from './dictionaries'
import { createConsoleLogger } from './logger'
import { startRoomsServer } from './server'

/**
 * Entry point of the temporary demo rooms server (plan R2). Environment:
 * PORT, HOST, ALLOWED_ORIGINS, DICTIONARY_DIR, LEXCRAFT_DEV=1, and the optional
 * ACCOUNT_TICKET_SECRET (verifies room tickets of signed-in players; unset = guests only),
 * and the optional pair ACCOUNT_INTERNAL_URL + ACCOUNT_INTERNAL_TOKEN (posts match records; either unset = nothing is posted).
 */

const log = createConsoleLogger()

let config
try {
  config = loadConfig(process.env)
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message)
    process.exit(2)
  }
  throw error
}

const dictionaries = createDictionaryStore(createFsWordListSource(config.dictionaryDir))
// Warm the word lists; a failure is logged and creation is refused (`server-busy`) until it loads.
dictionaries.ensure(['en', 'vi']).catch((error: unknown) => {
  log('dictionary.failed', { dir: config.dictionaryDir, reason: error instanceof Error ? error.name : 'error' })
})

const server = startRoomsServer(config, { dictionaries, logger: log })
log('server.started', {
  url: server.url,
  dev: config.dev,
  tickets: config.ticketSecret !== undefined,
  records: config.accountUrl !== undefined && config.accountToken !== undefined,
})

const shutdown = (signal: string) => {
  log('server.stopping', { signal })
  void server.stop().finally(() => process.exit(0))
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
