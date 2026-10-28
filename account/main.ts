import { ConfigError, loadConfig, googleEnabled } from './config'
import { createConsoleLogger } from './logger'
import { startAccountServer } from './server'

/**
 * Entry point of the account service (plan unit A1). Environment: see
 * `account/.env.example`. Secrets are read here and never logged.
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

let server
try {
  server = await startAccountServer(config, { logger: log })
} catch (error) {
  log('server.failed', { reason: error instanceof Error ? error.name : 'error' })
  process.exit(1)
}
log('server.started', {
  url: server.url,
  dev: config.dev,
  google: googleEnabled(config),
  tickets: config.ticketSecret !== null,
  internal: config.internalToken !== null,
})

const shutdown = (signal: string) => {
  log('server.stopping', { signal })
  void server.stop().finally(() => process.exit(0))
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
