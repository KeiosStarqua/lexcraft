import { ArrowsClockwise, Check, MapPin, Plus, SignIn, WifiSlash } from '@phosphor-icons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useMemo, useState, type FormEvent } from 'react'
import {
  DEFAULT_ROOM_LANGUAGES,
  DEFAULT_ROOM_PLAYERS,
  DEFAULT_VENUE,
  MAX_ROOM_PLAYERS,
  MIN_ROOM_PLAYERS,
  ROOM_CODE_LENGTH,
  sanitizeNickname,
  type ChallengeInput,
  type RoomListing,
} from '@/core'
import { AccountChip } from '@/features/account'
import { useLang } from '@/features/account/lang'
import { useSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Badge } from '@/shared/ui/badge'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { PageShell } from '@/shared/ui/page-shell'
import { createRoomRequest, openRoomsQueryOptions } from './api'
import {
  afterSeatsChanged,
  ChallengeFields,
  checkForm,
  DEFAULT_FORM,
  useAgeAffirmation,
  type ChallengeForm,
  type FormProblem,
} from './challenge'
import { isRoomCode, languageLabel, normalizeRoomCode, sortRoomsForTable, venueChipText } from './labels'
import { NicknameField } from './nickname-field'
import { nicknameFieldValue } from './nickname-prefill'
import { getRoomsStorage } from './storage'
import { useOnlineStatus } from './use-online-status'

const route = getRouteApi('/rooms')

const DEMO_ROOM_LANGUAGES = ['vi', 'en'] as const
const SEAT_CHOICES = Array.from(
  { length: MAX_ROOM_PLAYERS - MIN_ROOM_PLAYERS + 1 },
  (_, index) => MIN_ROOM_PLAYERS + index,
)

/** S1: nickname, open rooms of this venue, create a room, or type a code. */
export function RoomsPage() {
  const { venue: venueParam, table } = route.useSearch()
  const venue = venueParam ?? DEFAULT_VENUE
  const navigate = useNavigate()
  const storage = useMemo(getRoomsStorage, [])
  const online = useOnlineStatus()

  const session = useSession()
  // `typed` stays null until the player edits the field: the profile nickname fills it, never overwriting typed text.
  const [typed, setTyped] = useState<string | null>(null)
  const nickname = nicknameFieldValue({
    typed,
    stored: storage.nickname.get(),
    profileNickname: session.status === 'signed-in' ? session.profile.nickname : null,
  })
  const [nicknameError, setNicknameError] = useState<string | null>(null)
  const [languages, setLanguages] = useState<readonly string[]>(DEFAULT_ROOM_LANGUAGES)
  const [seats, setSeats] = useState(DEFAULT_ROOM_PLAYERS)
  const [lang] = useLang()
  const age = useAgeAffirmation(storage)
  const [form, setForm] = useState<ChallengeForm>(DEFAULT_FORM)
  const [ageChecked, setAgeChecked] = useState(false)
  const [formProblem, setFormProblem] = useState<FormProblem | null>(null)
  const [codeInput, setCodeInput] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const [last] = useState(() => storage.last.get())

  const rooms = useQuery(openRoomsQueryOptions(venue, online))
  const sorted = useMemo(() => sortRoomsForTable(rooms.data ?? [], table), [rooms.data, table])
  const chip = venueChipText(venueParam, table)

  /** Validates the nickname, remembers it, and opens the room page (which joins at once). */
  const enter = (code: string): void => {
    const clean = sanitizeNickname(nickname)
    if (clean === null) {
      setNicknameError('Enter a nickname (1 to 16 characters).')
      document.getElementById('rooms-nickname')?.focus()
      return
    }
    setTyped(clean)
    storage.nickname.set(clean)
    storage.intent.mark(code)
    void navigate({ to: '/rooms/$code', params: { code } })
  }

  const create = useMutation({
    mutationFn: (challenge: ChallengeInput) =>
      createRoomRequest({
        venue,
        table,
        config: { maxPlayers: seats, languages },
        challenge,
      }),
    onSuccess: ({ code }, challenge) => {
      if (challenge.mode === 'friendly-bet' && !age.affirmed) age.remember()
      enter(code)
    },
  })

  /** Plain Friendly goes straight through; a Friendly Bet is checked first (text, two seats, 18+). */
  const submitCreate = (): void => {
    const checked = checkForm(form, { seats, ageAffirmed: age.affirmed || ageChecked, lang })
    if (!checked.ok) {
      setFormProblem(checked.problem)
      return
    }
    setFormProblem(null)
    create.mutate(checked.challenge)
  }

  const submitCode = (event: FormEvent): void => {
    event.preventDefault()
    const code = normalizeRoomCode(codeInput)
    if (!isRoomCode(code)) {
      setCodeError(`Room codes have ${ROOM_CODE_LENGTH} letters or digits, like K7QM.`)
      return
    }
    setCodeError(null)
    enter(code)
  }

  const toggleLanguage = (code: string): void =>
    setLanguages((current) =>
      current.includes(code)
        ? current.length > 1
          ? current.filter((item) => item !== code)
          : current
        : [...current, code],
    )

  const createDisabled = !online || create.isPending

  return (
    <PageShell title="Play online" description="Play with a friend, each on your own phone.">
      {chip ? (
        <p className="flex items-center gap-2 self-start rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium">
          <MapPin aria-hidden size={16} />
          <span>{chip}</span>
        </p>
      ) : null}

      {!online ? (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive bg-card p-3 text-sm text-destructive"
        >
          <WifiSlash aria-hidden size={20} />
          Online play needs a connection. Local games still work offline.
        </p>
      ) : null}

      {last ? (
        <Card>
          <CardTitle>Your game is waiting</CardTitle>
          <CardDescription>
            You were in room {last.code}
            {last.table ? ` at table ${last.table}` : ''}.
          </CardDescription>
          <Button asChild>
            <Link to="/rooms/$code" params={{ code: last.code }}>
              <SignIn aria-hidden size={20} />
              Rejoin room {last.code}
            </Link>
          </Button>
        </Card>
      ) : null}

      <AccountChip className="self-start" />

      <Card>
        <CardTitle>Who are you?</CardTitle>
        <NicknameField
          id="rooms-nickname"
          value={nickname}
          error={nicknameError}
          onChange={(value) => {
            setTyped(value)
            setNicknameError(null)
          }}
        />
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2">
          <CardTitle id="open-rooms-heading">Open rooms</CardTitle>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh open rooms"
            disabled={!online || rooms.isFetching}
            onClick={() => void rooms.refetch()}
          >
            <ArrowsClockwise aria-hidden size={20} className={rooms.isFetching ? 'animate-spin' : undefined} />
          </Button>
        </div>
        <OpenRooms
          loading={rooms.isPending && online}
          failed={rooms.isError}
          rooms={sorted}
          table={table}
          disabled={!online}
          onJoin={(room) => enter(room.code)}
        />
      </Card>

      <Card>
        <CardTitle id="create-heading">Start a new room</CardTitle>
        <div className="flex flex-col gap-2">
          <p id="create-language-label" className="text-sm font-medium">
            Language
          </p>
          <div role="group" aria-labelledby="create-language-label" className="flex flex-wrap gap-2">
            {DEMO_ROOM_LANGUAGES.map((code) => {
              const selected = languages.includes(code)
              return (
                <Button
                  key={code}
                  type="button"
                  aria-pressed={selected}
                  variant={selected ? 'default' : 'outline'}
                  onClick={() => toggleLanguage(code)}
                >
                  {selected ? <Check aria-hidden weight="bold" size={16} /> : null}
                  {languageLabel(code)}
                </Button>
              )
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p id="create-seats-label" className="text-sm font-medium">
            Players
          </p>
          <div role="radiogroup" aria-labelledby="create-seats-label" className="grid grid-cols-3 gap-2">
            {SEAT_CHOICES.map((count) => (
              <Button
                key={count}
                type="button"
                role="radio"
                aria-checked={seats === count}
                variant={seats === count ? 'default' : 'outline'}
                onClick={() => {
                  setSeats(count)
                  setForm((current) => afterSeatsChanged(current, count))
                  setFormProblem(null)
                }}
              >
                {count}
              </Button>
            ))}
          </div>
        </div>
        <ChallengeFields
          idPrefix="create-challenge"
          lang={lang}
          form={form}
          onChange={(next) => {
            setForm(next)
            setFormProblem(null)
          }}
          seats={seats}
          ageAffirmed={age.affirmed}
          ageChecked={ageChecked}
          onAgeChange={(checked) => {
            setAgeChecked(checked)
            setFormProblem(null)
          }}
          problem={formProblem}
        />
        {create.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {create.error.message}
          </p>
        ) : null}
        <Button size="lg" disabled={createDisabled} onClick={submitCreate}>
          <Plus aria-hidden weight="bold" size={20} />
          {create.isPending ? 'Creating…' : 'Create room'}
        </Button>
      </Card>

      <Card>
        <CardTitle id="code-heading">Have a code?</CardTitle>
        <form className="flex flex-col gap-2" onSubmit={submitCode}>
          <Label htmlFor="rooms-code">Room code</Label>
          <div className="flex gap-2">
            <Input
              id="rooms-code"
              value={codeInput}
              maxLength={ROOM_CODE_LENGTH + 2}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              inputMode="text"
              placeholder="K7QM"
              className="font-mono tracking-widest uppercase"
              aria-invalid={codeError ? true : undefined}
              aria-describedby={codeError ? 'rooms-code-error' : undefined}
              onChange={(event) => {
                setCodeInput(event.target.value)
                setCodeError(null)
              }}
            />
            <Button type="submit" variant="secondary" disabled={!online}>
              Join
            </Button>
          </div>
          {codeError ? (
            <p id="rooms-code-error" role="alert" className="text-sm text-destructive">
              {codeError}
            </p>
          ) : null}
        </form>
      </Card>

      <Button asChild variant="ghost" className="self-start">
        <Link to="/new-game">Play on this device instead</Link>
      </Button>
    </PageShell>
  )
}

interface OpenRoomsProps {
  loading: boolean
  failed: boolean
  rooms: readonly RoomListing[]
  table: string | undefined
  disabled: boolean
  onJoin: (room: RoomListing) => void
}

function OpenRooms({ loading, failed, rooms, table, disabled, onJoin }: OpenRoomsProps) {
  if (loading) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Looking for open rooms…
      </p>
    )
  }
  return (
    <>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load the open rooms. Trying again…
        </p>
      ) : null}
      {rooms.length === 0 && !failed ? (
        <p role="status" className="text-sm text-muted-foreground">
          No open rooms. Create one and your friend can join it.
        </p>
      ) : null}
      {rooms.length > 0 ? (
        <ul aria-label="Open rooms" className="flex flex-col gap-2">
          {rooms.map((room) => (
            <li
              key={room.code}
              className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate font-medium">
                  {room.host}
                  {table !== undefined && room.table === table ? (
                    <span className="ml-2 text-sm font-normal text-muted-foreground">your table</span>
                  ) : null}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  {room.table ? <span>Table {room.table}</span> : null}
                  <span aria-label={`${room.seats} of ${room.maxPlayers} seats taken`}>
                    {room.seats}/{room.maxPlayers}
                  </span>
                  {room.languages.map((code) => (
                    <Badge key={code}>{languageLabel(code)}</Badge>
                  ))}
                </p>
              </div>
              <Button disabled={disabled} aria-label={`Join ${room.host}'s room`} onClick={() => onJoin(room)}>
                Join
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}
