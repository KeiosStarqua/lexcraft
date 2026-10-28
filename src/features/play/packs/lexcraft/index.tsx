import {
  createSeededRandom,
  lexcraftPack,
  toGameState,
  type Board,
} from '@/core'
import { toBoardView, type BoardTiles, type BoardView } from '@/shared/board'
import type { PackUi } from '../../pack-ui'
import { RackPanel } from './rack-panel'
import { ScoreBar } from './hud'
import {
  createSession,
  currentRack,
  lexcraftMessages,
  sessionReducer,
  shuffledOrder,
  type PlayAction,
  type PlaySession,
} from './session'
import { GameOverPanel, HandoffOverlay } from './turn-screens'

/** One `BoardView` per board object, so the Phaser board only redraws when the board changes. */
const views = new WeakMap<Board, BoardView>()

/** The Lexcraft screens: rack, count-based score bar, hand-off cover (behavior frozen, plan 5.1). */
export const packUi: PackUi<PlaySession, PlayAction> = {
  id: 'lexcraft',
  createSession(setup, env) {
    const random = setup.seed === undefined ? env.random : createSeededRandom(setup.seed)
    return createSession(toGameState(lexcraftPack.createState(setup, { ...env, random })))
  },
  reducer: sessionReducer,
  status: (session) => ({
    board: session.game.board,
    placed: session.game.letters.filter((letter) => letter !== null).length,
    error: session.error,
    lastMove: session.lastMove,
    handoff: session.handoff,
    finished: session.game.status === 'finished',
  }),
  boardView(session) {
    const { board, env } = session.game
    let view = views.get(board)
    if (!view) {
      view = toBoardView(board, env.cellTypes)
      views.set(board, view)
    }
    return view
  },
  boardTiles: (session): BoardTiles => ({
    letters: session.game.letters,
    pending: session.draft.pending.map(({ x, y, letter }) => ({ x, y, letter })),
  }),
  onCellTap: (_session, x, y) => ({ type: 'tap-cell', x, y }),
  messages: lexcraftMessages,
  Hud: ({ session }) => <ScoreBar game={session.game} />,
  Controls: ({ session, dispatch }) =>
    session.game.status === 'finished' ? (
      <GameOverPanel game={session.game} />
    ) : (
      <RackPanel
        session={session}
        dispatch={dispatch}
        onShuffle={() =>
          dispatch({ type: 'shuffle', order: shuffledOrder(currentRack(session.game).length) })
        }
      />
    ),
  Handoff: ({ session, dispatch }) => (
    <HandoffOverlay
      game={session.game}
      lastMove={session.lastMove}
      onContinue={() => dispatch({ type: 'continue' })}
    />
  ),
}
