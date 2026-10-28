import { createDefaultCellTypeRegistry, type Board, type PackId } from '@/core'
import { toBoardView } from '@/shared/board'
import type { PackUi } from '../pack-ui'

interface StubSession {
  readonly board: Board
}

/**
 * UI of a pack that has no rules yet. It is never mounted (the core stub fails
 * `validateSetup`, so `/play` shows an error first); it exists so the
 * registry resolves all three ids. The pack's unit replaces the calling file.
 */
export function createStubPackUi(id: PackId): PackUi<StubSession, unknown> {
  const registry = createDefaultCellTypeRegistry()
  return {
    id,
    createSession: (setup) => ({ board: setup.board }),
    reducer: (session) => session,
    status: (session) => ({
      board: session.board,
      placed: 0,
      error: null,
      lastMove: null,
      handoff: false,
      finished: false,
    }),
    boardView: (session) => toBoardView(session.board, registry),
    boardTiles: (session) => ({ letters: session.board.cells.map(() => null), pending: [] }),
    onCellTap: () => null,
    messages: () => '',
    Hud: () => null,
    Controls: () => null,
  }
}
