import { ArrowLeft, ArrowsClockwise } from '@phosphor-icons/react'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import { sanitizeNickname, type RoomClosedReason, type RoomView } from '@/core'
import { useLang } from '@/features/account/lang'
import { useSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { fetchRoomTicket, type TicketResult } from './api'
import { ResultReminder } from './challenge'
import { isRoomCode } from './labels'
import { Lobby } from './lobby'
import { NicknameField } from './nickname-field'
import { nicknameFieldValue } from './nickname-prefill'
import { OnlineGame } from './online-game'
import { getRoomsStorage, type RoomsStorage } from './storage'
import type { RoomTransport } from './transport'
import { useOnlineStatus } from './use-online-status'
import { useRoomConnection } from './use-room-connection'

const route = getRouteApi('/rooms/$code')

const FALLBACK_NICKNAME = 'Player'

interface RoomPageProps {
  /** Injected for tests and offline UI work; the route uses the real WebSocket. */
  transport?: RoomTransport
  storage?: RoomsStorage
}

/** `/rooms/ABCD`: invite link or manual code. Joins straight away when this browser has a seat or the guest just picked the room. */
export function RoomPage({ transport, storage }: RoomPageProps) {
  const { code } = route.useParams()
  const normalized = code.toUpperCase()
  if (!isRoomCode(normalized)) {
    return (
      <RoomMessage
        title="That room code is not valid"
        text="Room codes have 4 letters or digits, like K7QM. Check the code and try again."
      />
    )
  }
  // A different code is a different room: remount.
  return <RoomEntry key={normalized} code={normalized} {...(transport ? { transport } : {})} {...(storage ? { storage } : {})} />
}

function RoomEntry({ code, transport, storage = getRoomsStorage() }: RoomPageProps & { code: string }) {
  const [nickname, setNickname] = useState<string | null>(() =>
    storage.token.get(code) !== null || storage.intent.has(code)
      ? (storage.nickname.get() ?? FALLBACK_NICKNAME)
      : null,
  )

  if (nickname === null) {
    return (
      <JoinGate
        code={code}
        stored={storage.nickname.get()}
        onJoin={(clean) => {
          storage.nickname.set(clean)
          storage.intent.mark(code)
          setNickname(clean)
        }}
      />
    )
  }
  return (
    <RoomSession
      code={code}
      nickname={nickname}
      {...(transport ? { transport } : {})}
      storage={storage}
    />
  )
}

/** Asks for a nickname when someone opens an invite link with no seat yet. */
function JoinGate({ code, stored, onJoin }: { code: string; stored: string | null; onJoin: (nickname: string) => void }) {
  // `typed` stays null until the player edits the field, so a profile that loads late fills it without overwriting anything typed.
  const [typed, setTyped] = useState<string | null>(null)
  const session = useSession()
  const value = nicknameFieldValue({
    typed,
    stored,
    profileNickname: session.status === 'signed-in' ? session.profile.nickname : null,
  })
  const [error, setError] = useState<string | null>(null)
  const online = useOnlineStatus()

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    const clean = sanitizeNickname(value)
    if (clean === null) {
      setError('Enter a nickname (1 to 16 characters).')
      return
    }
    onJoin(clean)
  }

  return (
    <Shell title={`Join room ${code}`} description="A friend invited you to play Lexcraft.">
      {!online ? (
        <p role="alert" className="rounded-lg border border-destructive bg-card p-3 text-sm text-destructive">
          Online play needs a connection.
        </p>
      ) : null}
      <form onSubmit={submit}>
        <Card>
          <NicknameField id="join-nickname" value={value} error={error} autoFocus onChange={(next) => { setTyped(next); setError(null) }} />
          <Button type="submit" size="lg" disabled={!online}>
            Join room
          </Button>
        </Card>
      </form>
    </Shell>
  )
}

function RoomSession({
  code,
  nickname,
  transport,
  storage,
}: {
  code: string
  nickname: string
  transport?: RoomTransport
  storage: RoomsStorage
}) {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const ticketSource = useTicketSource()
  const { client, snapshot } = useRoomConnection({
    code,
    nickname,
    storage,
    ticketSource,
    ...(transport ? { transport } : {}),
  })
  const { view, phase, fatal } = snapshot
  const back = useMemo(() => ({ to: '/rooms' as const }), [])

  const leave = (): void => {
    const venue = view?.venue
    const table = view?.table ?? undefined
    client.leave()
    void navigate({ to: '/rooms', search: { venue, table } })
  }

  if (phase === 'failed' && fatal) {
    return (
      <RoomMessage
        title="Cannot join this room"
        text={fatal.code === 'room-not-found' ? `Room ${code} was not found. It may have expired. Check the code and try again.` : fatal.message}
        action={
          fatal.code === 'server-busy' ? (
            <Button onClick={() => client.retryNow()}>
              <ArrowsClockwise aria-hidden size={20} />
              Try again
            </Button>
          ) : null
        }
      />
    )
  }

  if (view === null) {
    return (
      <Shell title={`Room ${code}`}>
        <p role="status" className="text-muted-foreground">
          {!online
            ? 'Online play needs a connection.'
            : phase === 'reconnecting'
              ? 'Reconnecting…'
              : 'Joining the room…'}
        </p>
        <Button asChild variant="outline" className="self-start">
          <Link {...back}>Back to rooms</Link>
        </Button>
      </Shell>
    )
  }

  if (view.status === 'closed') {
    return <RoomClosedMessage reason={view.closedReason} view={view} />
  }

  if (view.status === 'lobby') {
    return (
      <Lobby
        view={view}
        reconnecting={phase === 'reconnecting'}
        error={snapshot.error}
        onStart={() => client.startGame()}
        onChallenge={(challenge) => client.proposeChallenge(challenge)}
        onAgree={() => client.agree()}
        storage={storage}
        onLeave={leave}
      />
    )
  }

  return <OnlineGame view={view} snapshot={snapshot} client={client} />
}

/**
 * Room tickets for the connection (plan unit A4). The room client is created
 * once, so the source reads the session at call time: a known guest (or an
 * account service that is down) skips the request, while a session that is
 * still loading asks and lets the `401` decide. It never throws.
 */
function useTicketSource(): () => Promise<TicketResult> {
  const session = useSession()
  const latest = useRef(session)
  latest.current = session
  return useCallback(
    () => (latest.current.status === 'guest' ? Promise.resolve<TicketResult>({ kind: 'guest' }) : fetchRoomTicket()),
    [],
  )
}

const CLOSED_TEXT: Record<RoomClosedReason, string> = {
  'host-left': 'The host closed the room.',
  abandoned: 'The game was ended because a player was away. No winner is recorded.',
  expired: 'This room expired because nobody was using it.',
}

function RoomClosedMessage({ reason, view }: { reason: RoomClosedReason | null; view: RoomView }) {
  const [lang] = useLang()
  return (
    <RoomMessage
      title="This room is closed"
      text={reason ? CLOSED_TEXT[reason] : 'This room is no longer open.'}
      venue={view.venue}
      table={view.table ?? undefined}
      extra={<ResultReminder view={view} lang={lang} />}
    />
  )
}

function RoomMessage({
  title,
  text,
  action,
  extra,
  venue,
  table,
}: {
  title: string
  text: string
  action?: React.ReactNode
  /** Shown under the text (the Friendly Bet "no winner" line of an ended game). */
  extra?: React.ReactNode
  venue?: string
  table?: string | undefined
}) {
  return (
    <Shell title={title}>
      <Card>
        <CardTitle className="sr-only">{title}</CardTitle>
        <CardDescription role="alert" className="text-base text-foreground">
          {text}
        </CardDescription>
        {extra}
        {action}
        <Button asChild variant="secondary">
          <Link to="/rooms" search={{ venue, table }}>
            <ArrowLeft aria-hidden size={20} />
            Back to rooms
          </Link>
        </Button>
      </Card>
    </Shell>
  )
}

/** Page frame for the Room screens that are not the board (the Home back link does not apply). */
function Shell({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </header>
      {children}
    </main>
  )
}
