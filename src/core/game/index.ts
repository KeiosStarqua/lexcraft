/**
 * Compatibility shim: the Lexcraft game now lives in `packs/lexcraft` behind
 * the `RulePack` interface. Existing callers (rooms, UI, tests) keep importing
 * `createGame`, `placeMove`, `exchangeTiles`, `passTurn` and `GameState` from
 * here or from `@/core`.
 */
export * from '../packs/lexcraft/actions'
export type { ActionError, ActionErrorCode, Placement, PlayAnalysis } from '../packs/lexcraft/place'
export { analyzePlacement } from '../packs/lexcraft/place'
export * from '../packs/lexcraft/score'
export * from '../packs/lexcraft/setup'
export * from '../packs/lexcraft/state'
