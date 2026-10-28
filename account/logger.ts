/**
 * One-line structured logs. Fields are counts, route names, status codes and
 * error names only: never emails, tokens, nicknames, avatar bytes or secrets.
 */
export type LogFields = Record<string, string | number | boolean | null>
export type Logger = (event: string, fields?: LogFields) => void

export const silentLogger: Logger = () => {}

export function createConsoleLogger(now: () => number = Date.now): Logger {
  return (event, fields = {}) => {
    console.log(JSON.stringify({ ts: new Date(now()).toISOString(), event, ...fields }))
  }
}

/** Strips anything that looks like an email address from a library message before it is logged. */
export const redactMessage = (message: string): string =>
  message.replace(/\S+@\S+/g, '[redacted]').replace(/\s+/g, ' ').trim().slice(0, 200)
