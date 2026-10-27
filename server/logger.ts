/**
 * One-line structured logs. Fields are room codes, venue/table labels and
 * counts only: never nicknames or tokens.
 */
export type LogFields = Record<string, string | number | boolean | null>
export type Logger = (event: string, fields?: LogFields) => void

export const silentLogger: Logger = () => {}

export function createConsoleLogger(now: () => number = Date.now): Logger {
  return (event, fields = {}) => {
    console.log(JSON.stringify({ ts: new Date(now()).toISOString(), event, ...fields }))
  }
}
