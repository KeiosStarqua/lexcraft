import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { END_GAME_AFTER_MS, type RoomView } from '@/core'
import { useLang } from '@/features/account/lang'
import { StatusLine, ScoreBar } from '@/features/play/hud'
import { RackPanel } from '@/features/play/rack-panel'
import { currentRack, shuffledOrder, type PlayAction } from '@/features/play/session'
import { GameOverPanel } from '@/features/play/turn-screens'
import { toBoardView, useBoardGame, ZoomControls, type BoardTiles } from '@/shared/board'
import { Button } from '@/shared/ui/button'
import { ResultReminder } from './challenge'
import { toCommit } from './commit'
import type { ClientSnapshot, RoomClient } from './room-client'
import {
  awayPlayers,
  createOnlineState,
  currentPlayerName,
  isMyTurn,
  onlineReducer,
  roomCellTypes,
  tableAvatars,
  toTableGame,
} from './viewer-session'

const AWAY_CHECK_MS = 15_000
const END_CONFIRM_MS = 4000

interface OnlineGameProps {
  /** A room with a game (`playing` or `finished`). */
  view: RoomView
  snapshot: ClientSnapshot
  client: RoomClient
}

/**
 * S3 / S4: the shared board with the viewer's own rack. Staging reuses the
 * single-device reducer; Play, Exchange and Pass become messages and the next
 * `view` from the server is the only thing that changes the game.
 */
export function OnlineGame({ view, snapshot, client }: OnlineGameProps) {
  const [state, dispatch] = useReducer(onlineReducer, view, (initial) => {
    const created = createOnlineState(initial)
    if (created === null) throw new Error('OnlineGame needs a room with a game')
    return created
  })
  // Adjusting state while rendering (instead of an effect) so a new snapshot never paints with the old rack.
  if (state.view !== view) dispatch({ type: 'view', view })

  const { session } = state
  const [lang] = useLang()
  const tableGame = useMemo(() => toTableGame(view), [view])
  const myTurn = isMyTurn(view)
  const finished = view.status === 'finished'
  const reconnecting = snapshot.phase === 'reconnecting'
  const locked = !myTurn || snapshot.busy || reconnecting

  const boardView = useMemo(
    () => toBoardView(session.game.board, roomCellTypes),
    [session.game.board],
  )
  const tiles = useMemo<BoardTiles>(
    () => ({
      letters: session.game.letters,
      pending: session.draft.pending.map(({ x, y, letter }) => ({ x, y, letter })),
    }),
    [session.game.letters, session.draft.pending],
  )
  const onCellTap = useCallback(
    (x: number, y: number) => {
      client.clearError()
      dispatch({ type: 'stage', action: { type: 'tap-cell', x, y } })
    },
    [client],
  )
  const { containerRef, controls } = useBoardGame(boardView, tiles, onCellTap)

  const act = useCallback(
    (action: PlayAction) => {
      client.clearError()
      if (action.type === 'play' || action.type === 'exchange' || action.type === 'pass') {
        if (locked) return
        const commit = toCommit(session, action.type, view.version)
        if (!commit.ok) {
          dispatch({ type: 'local-error', message: commit.error })
          return
        }
        const { message } = commit
        if (message.type === 'place') client.place(message.placements, message.base)
        else if (message.type === 'exchange') client.exchange(message.letters, message.base)
        else if (message.type === 'pass') client.pass(message.base)
        return
      }
      dispatch({ type: 'stage', action })
    },
    [client, locked, session, view.version],
  )

  const turnName = currentPlayerName(view)
  const notices = [
    reconnecting ? 'Reconnecting…' : '',
    !finished && !myTurn && turnName ? `Waiting for ${turnName}` : '',
    ...view.players
      .filter((player) => player.seat !== view.mySeat && !player.connected)
      .map((player) => `${player.nickname} is reconnecting…`),
  ]

  const placed = session.game.letters.filter((letter) => letter !== null).length
  const presence = view.players.map((player) => player.connected)
  const avatars = useMemo(() => tableAvatars(view), [view])

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-board-background">
      {tableGame ? (
        <ScoreBar
          game={tableGame}
          presence={presence}
          avatars={avatars}
          leave={{ to: '/rooms', label: 'Back to rooms' }}
        />
      ) : null}

      <div className="relative min-h-0 flex-1">
        <div
          ref={containerRef}
          role="application"
          aria-label={`Game board, ${session.game.board.width} by ${session.game.board.height}, ${placed} letters placed. Tap a cell to place the selected letter. Drag or use arrow keys to pan; pinch, scroll, plus and minus to zoom.`}
          tabIndex={0}
          className="absolute inset-0 touch-none outline-none [&>canvas]:block"
        />
        <StatusLine
          error={session.error ?? snapshot.error?.message ?? null}
          lastMove={view.game?.lastMove ?? null}
          notice={notices}
        />
        <ZoomControls controls={controls} />
      </div>

      {view.status === 'playing' ? <AbandonedGame view={view} client={client} /> : null}

      {finished && tableGame ? (
        <>
          <ResultReminder view={view} lang={lang} className="bg-background/95 px-3 pt-3" />
          <GameOverPanel
            game={tableGame}
            avatars={avatars}
            exit={{ label: 'Back to rooms', venue: view.venue, table: view.table ?? undefined }}
          />
        </>
      ) : (
        <RackPanel
          session={session}
          dispatch={act}
          disabled={locked}
          label={myTurn ? 'Your turn' : 'Your letters'}
          hint={myTurn ? undefined : turnName ? `Wait for ${turnName} to play.` : undefined}
          onShuffle={() =>
            dispatch({
              type: 'stage',
              action: { type: 'shuffle', order: shuffledOrder(currentRack(session.game).length) },
            })
          }
        />
      )}
    </main>
  )
}

/** Q3: after 5 minutes away, the others may end the game (no winner). */
function AbandonedGame({ view, client }: { view: RoomView; client: RoomClient }) {
  const [now, setNow] = useState(() => Date.now())
  const [armed, setArmed] = useState(false)
  const anyoneAway = view.players.some((player) => player.seat !== view.mySeat && !player.connected)

  useEffect(() => {
    if (!anyoneAway) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), AWAY_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [anyoneAway])

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), END_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [armed])

  const away = awayPlayers(view, now)
  if (away.length === 0) return null
  const names = away.map((player) => player.nickname).join(' and ')
  const minutes = Math.round(END_GAME_AFTER_MS / 60_000)

  return (
    <section
      aria-label="End game"
      className="flex items-center gap-3 border-t border-border bg-card p-3"
    >
      <p className="min-w-0 flex-1 text-sm">
        {names} {away.length === 1 ? 'has' : 'have'} been away for {minutes} minutes. You can end the game; no winner is recorded.
      </p>
      <Button
        variant={armed ? 'default' : 'outline'}
        onClick={() => {
          if (!armed) {
            setArmed(true)
            return
          }
          setArmed(false)
          client.endGame()
        }}
      >
        {armed ? 'Tap to confirm' : 'End game'}
      </Button>
    </section>
  )
}
