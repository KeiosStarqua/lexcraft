import { DEFAULT_PACK_ID, defaultPlayerName, getRulePack, type PackId } from '@/core'
import type { SetupValues } from './setup-schema'

/** A custom board from the editor, already decoded: its share payload and size. */
export interface CustomBoardChoice {
  readonly payload: string
  readonly width: number
  readonly height: number
}

/** The `/play` search params New Game produces (the shape of `playSearchSchema` input). */
export interface PlayLinkSearch {
  mode?: PackId
  puzzle?: string
  names: string[]
  languages?: string[]
  width?: number
  height?: number
  board?: string
}

/**
 * The /play link for the chosen setup, driven by the mode's capabilities:
 * languages only when the player picks them; a preset-only mode sends its
 * puzzle id and no board; an editable mode sends the editor board, else its
 * preset id, else the plain size. Lexcraft omits `mode` so its links stay
 * identical to the ones made before modes existed.
 */
export function buildPlaySearch(values: SetupValues, custom: CustomBoardChoice | null): PlayLinkSearch {
  const caps = getRulePack(values.mode).capabilities
  const search: PlayLinkSearch = {
    names: values.playerNames
      .slice(0, values.playerCount)
      .map((name, index) => name.trim() || defaultPlayerName(index)),
  }
  if (values.mode !== DEFAULT_PACK_ID) search.mode = values.mode
  if (caps.languages === 'player-chosen') search.languages = values.languages
  if (caps.board === 'preset-only') {
    if (values.presetId !== null) search.puzzle = values.presetId
  } else if (custom) {
    search.width = custom.width
    search.height = custom.height
    search.board = custom.payload
  } else if (values.presetId !== null) {
    search.puzzle = values.presetId
  } else {
    search.width = values.width
    search.height = values.height
  }
  return search
}
