import { ArrowClockwise, ArrowCounterClockwise, Eraser, Play, Warning } from '@phosphor-icons/react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import {
  createDefaultBoard,
  createDefaultCellTypeRegistry,
  decodeBoardShare,
  encodeBoardShare,
  hasStartCell,
  type Board,
  type CellTypeId,
} from '@/core'
import { BoardSizeField, readBoardHash } from '@/shared/board'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { PageShell } from '@/shared/ui/page-shell'
import { CellPalette } from './cell-palette'
import { getBrowserStorage, loadDraft, saveDraft } from './draft-storage'
import { EditorBoard } from './editor-board'
import { createEditorState, editorReducer } from './editor-state'
import { SaveShareCard, type EditorNotice } from './save-share-card'

const registry = createDefaultCellTypeRegistry()

function initialBoard(): Board {
  // Client only (SPA): the last board edited on this device, else the default board.
  const storage = getBrowserStorage()
  return (storage ? loadDraft(storage) : null) ?? createDefaultBoard()
}

/**
 * Board editor: paint cells from the locked catalog onto a board of 5×5 to
 * 25×25, save/open Board JSON v1, share a link, and play the board.
 */
export function BoardEditorPage() {
  const navigate = useNavigate()
  const hash = useLocation({ select: (location) => location.hash })
  const [state, dispatch] = useReducer(editorReducer, undefined, () => createEditorState(initialBoard()))
  const [selected, setSelected] = useState<CellTypeId>('word-2')
  const [notice, setNotice] = useState<EditorNotice | null>(null)
  const { board } = state
  const playable = useMemo(() => hasStartCell(board, registry), [board])

  // Keep the board across reloads and trips to the game.
  useEffect(() => {
    const storage = getBrowserStorage()
    if (storage) saveDraft(storage, board)
  }, [board])

  // Opening a share link (`/editor#board=...`) loads that board, then drops the hash so a reload keeps editing.
  useEffect(() => {
    const payload = readBoardHash(hash)
    if (payload === null) return
    const result = decodeBoardShare(payload)
    if (result.ok) {
      dispatch({ type: 'load', board: result.board })
      setNotice({ kind: 'info', text: 'Opened a shared board. Undo brings your previous board back.' })
    } else {
      setNotice({ kind: 'error', text: `That board link cannot be opened: ${result.error}.` })
    }
    void navigate({ to: '/editor', replace: true })
  }, [hash, navigate])

  const onCellTap = useCallback(
    (x: number, y: number) => {
      dispatch({ type: 'paint', x, y, cell: selected })
      setNotice({ kind: 'info', text: `Column ${x + 1}, row ${y + 1}: ${registry.get(selected).label}.` })
    },
    [selected],
  )

  const play = () => {
    void navigate({ to: '/new-game', search: { board: encodeBoardShare(board) } })
  }

  return (
    <PageShell
      title="Board editor"
      description="Design your own board: pick a cell type, tap cells to paint them, then save, share or play it."
    >
      <section aria-labelledby="board-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="board-heading" className="text-lg font-semibold">
            Board {board.width}×{board.height}
          </h2>
          <div role="group" aria-label="Edit history" className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Undo"
              disabled={state.past.length === 0}
              onClick={() => dispatch({ type: 'undo' })}
            >
              <ArrowCounterClockwise aria-hidden size={20} />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Redo"
              disabled={state.future.length === 0}
              onClick={() => dispatch({ type: 'redo' })}
            >
              <ArrowClockwise aria-hidden size={20} />
            </Button>
            <Button type="button" variant="outline" onClick={() => dispatch({ type: 'clear' })}>
              <Eraser aria-hidden size={20} />
              Clear
            </Button>
          </div>
        </div>
        <EditorBoard board={board} onCellTap={onCellTap} />
        <p
          role={notice?.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={notice?.kind === 'error' ? 'text-sm text-destructive' : 'min-h-5 text-sm text-muted-foreground'}
        >
          {notice?.text ?? 'Tap a cell to paint it. Drag to pan, pinch or scroll to zoom.'}
        </p>
      </section>

      <CellPalette selected={selected} onSelect={setSelected} />

      <Card>
        <CardTitle>Board size</CardTitle>
        <CardDescription>
          Width and height can each be 5 to 25. Existing cells stay where they are; growing adds plain cells on the
          right and bottom, shrinking crops them.
        </CardDescription>
        <BoardSizeField
          width={board.width}
          height={board.height}
          onChange={(size) => dispatch({ type: 'resize', ...size })}
        />
      </Card>

      <SaveShareCard
        board={board}
        onLoad={(loaded) => dispatch({ type: 'load', board: loaded })}
        onNotice={setNotice}
      />

      <Card>
        <CardTitle>Play this board</CardTitle>
        {playable ? (
          <CardDescription>
            Choose players and language next. The first play of the game must cover a start cell.
          </CardDescription>
        ) : (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive p-3 text-sm text-destructive">
            <Warning aria-hidden size={20} className="mt-0.5 shrink-0" />
            <p>A playable board needs at least one start cell. Paint one, or add it in the centre.</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="lg" disabled={!playable} onClick={play}>
            <Play aria-hidden weight="fill" size={20} />
            Play this board
          </Button>
          {playable ? null : (
            <Button type="button" size="lg" variant="outline" onClick={() => dispatch({ type: 'add-start' })}>
              Add centre start
            </Button>
          )}
        </div>
      </Card>
    </PageShell>
  )
}
