import { ArrowLeft, ArrowsClockwise } from '@phosphor-icons/react'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useMemo, useState, type FormEvent } from 'react'
import { sanitizeNickname, type RoomClosedReason, type RoomView } from '@/core'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { isRoomCode } from './labels'
import { Lobby } from './lobby'
import { NicknameField } from './nickname-field'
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
        initial={storage.nickname.get() ?? ''}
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
function JoinGate({ code, initial, onJoin }: { code: string; initial: string; onJoin: (nickname: string) => void }) {
  const [value, setValue] = useState(initial)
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
          <NicknameField id="join-nickname" value={value} error={error} autoFocus onChange={(next) => { setValue(next); setError(null) }} />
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
  const { client, snapshot } = useRoomConnection({
    code,
    nickname,
    storage,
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
        error={snapshot.error?.message ?? null}
        onStart={() => client.startGame()}
        onLeave={leave}
      />
    )
  }

  return <OnlineGame view={view} snapshot={snapshot} client={client} />
}

const CLOSED_TEXT: Record<RoomClosedReason, string> = {
  'host-left': 'The host closed the room.',
  abandoned: 'The game was ended because a player was away. No winner is recorded.',
  expired: 'This room expired because nobody was using it.',
}

function RoomClosedMessage({ reason, view }: { reason: RoomClosedReason | null; view: RoomView }) {
  return (
    <RoomMessage
      title="This room is closed"
      text={reason ? CLOSED_TEXT[reason] : 'This room is no longer open.'}
      venue={view.venue}
      table={view.table ?? undefined}
    />
  )
}

function RoomMessage({
  title,
  text,
  action,
  venue,
  table,
}: {
  title: string
  text: string
  action?: React.ReactNode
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
