import { crosswordPack } from '@/core'
import type { PackUi } from '../../pack-ui'
import { crosswordBoardTiles, crosswordBoardView } from './board-data'
import { CrosswordControls } from './controls'
import { CrosswordHud } from './hud'
import {
  createSession,
  crosswordMessages,
  sessionReducer,
  type CrosswordAction,
  type CrosswordUiSession,
} from './session'

/** The Crossword screens: clue bar, letter keyboard, check / reveal, solved panel (plan 5.2). */
export const packUi: PackUi<CrosswordUiSession, CrosswordAction> = {
  id: crosswordPack.id,
  createSession,
  reducer: sessionReducer,
  status: (session) => ({
    board: session.game.setup.board,
    placed: session.game.pack.entries.filter((letter) => letter !== null).length,
    error: session.error,
    lastMove: session.lastMove,
    handoff: false,
    finished: session.game.status === 'finished',
  }),
  boardView: crosswordBoardView,
  boardTiles: crosswordBoardTiles,
  onCellTap: (_session, x, y) => ({ type: 'tap-cell', x, y }),
  messages: (events) => crosswordMessages(events),
  Hud: CrosswordHud,
  Controls: CrosswordControls,
}
