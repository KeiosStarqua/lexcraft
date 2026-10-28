import { createSeededRandom, scrabbleLikePack, type Board } from '@/core'
import { toBoardView, type BoardTiles, type BoardView } from '@/shared/board'
import type { PackUi } from '../../pack-ui'
import { HandoffOverlay } from '../../shared-ui/turn-screens'
import { Controls } from './controls'
import { ScoreBar } from './hud'
import { createSession, wordRackMessages, wordRackReducer, type WordRackAction, type WordRackSession } from './session'

/** One `BoardView` per board object, so the Phaser board only redraws when the board changes. */
const views = new WeakMap<Board, BoardView>()

/**
 * The Word Rack screens (internal pack id `scrabble-like`; the UI never uses
 * the other name): rack with value subscripts, blank picker, score preview,
 * full-rack toast, itemized end screen, and the secret-rack hand-off cover.
 */
export const packUi: PackUi<WordRackSession, WordRackAction> = {
  id: 'scrabble-like',
  createSession(setup, env) {
    const random = setup.seed === undefined ? env.random : createSeededRandom(setup.seed)
    return createSession(scrabbleLikePack.createState(setup, { ...env, random }))
  },
  reducer: wordRackReducer,
  status: (session) => ({
    board: session.game.setup.board,
    placed: session.game.pack.letters.filter((tile) => tile !== null).length,
    error: session.error,
    lastMove: session.lastMove,
    handoff: session.handoff,
    finished: session.game.status === 'finished',
  }),
  boardView(session) {
    const { board } = session.game.setup
    let view = views.get(board)
    if (!view) {
      view = toBoardView(board, session.game.pack.env.cellTypes)
      views.set(board, view)
    }
    return view
  },
  boardTiles: (session): BoardTiles => ({
    letters: session.game.pack.letters.map((tile) => tile?.letter ?? null),
    values: session.game.pack.letters.map((tile) => (tile === null ? null : tile.blank === true ? 0 : (tile.value ?? 0))),
    pending: session.draft.pending.map(({ x, y, letter, value }) => ({ x, y, letter, value })),
  }),
  onCellTap: (_session, x, y) => ({ type: 'tap-cell', x, y }),
  messages: wordRackMessages,
  Hud: ({ session }) => <ScoreBar game={session.game} />,
  Controls,
  Handoff: ({ session, dispatch }) => (
    <HandoffOverlay
      nextName={session.game.players[session.game.currentPlayerIndex]?.name}
      lastMove={session.lastMove}
      onContinue={() => dispatch({ type: 'continue' })}
    />
  ),
}
