import { Copy, ShareNetwork, SignOut, Play } from '@phosphor-icons/react'
import { useState } from 'react'
import { MIN_ROOM_PLAYERS, type ChallengeInput, type RoomView } from '@/core'
import { useLang } from '@/features/account/lang'
import { cn } from '@/shared/lib/cn'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { challengeErrorText, ChallengeLobbyPanel, startBlockReason } from './challenge'
import { inviteUrl, languageLabel, venueChipText } from './labels'
import type { ClientIssue } from './room-client'
import { getRoomsStorage, type RoomsStorage } from './storage'

interface LobbyProps {
  view: RoomView
  reconnecting: boolean
  /** Last problem from the server, in plain language. */
  error: ClientIssue | null
  onStart: () => void
  /** Host: replaces the Friendly / Friendly Bet proposal. */
  onChallenge: (challenge: ChallengeInput) => boolean
  /** Joiner: accepts the Friendly Bet proposal. */
  onAgree: () => boolean
  storage?: RoomsStorage
  /** Guest: free the seat. Host: close the room. */
  onLeave: () => void
}

/** S2: the code, the invite link, who is seated, and Start for the host. */
export function Lobby({ view, reconnecting, error, onStart, onChallenge, onAgree, onLeave, storage = getRoomsStorage() }: LobbyProps) {
  const [lang] = useLang()
  const isHost = view.mySeat === view.host
  const host = view.players.find((player) => player.seat === view.host)
  const url = inviteUrl(window.location.origin, view.code)
  const [copied, setCopied] = useState(false)
  const seated = view.players.length
  // Friendly Bet: Start waits until every seat agreed (the server enforces it too).
  const agreementBlock = startBlockReason(view, lang)
  const canStart = seated >= MIN_ROOM_PLAYERS && !reconnecting && agreementBlock === null
  const place = venueChipText(view.venue, view.table ?? undefined)
  const canShare = typeof navigator.share === 'function'

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Clipboard blocked: the link stays selectable in the field below.
      document.getElementById('invite-link')?.focus()
    }
  }

  const share = async (): Promise<void> => {
    try {
      await navigator.share({ title: 'Lexcraft', text: `Join my Lexcraft game, room ${view.code}`, url })
    } catch {
      // Cancelled by the player.
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Lobby</h1>
        <p className="text-muted-foreground">
          {place ? `${place}. ` : ''}Share the code with your friend.
        </p>
      </header>

      <Card className="items-center text-center">
        <CardDescription id="room-code-label">Room code</CardDescription>
        <p
          aria-labelledby="room-code-label"
          className="font-mono text-6xl font-bold tracking-[0.2em] select-all"
        >
          {view.code}
        </p>
        <div className="flex w-full flex-col gap-2 text-left">
          <Label htmlFor="invite-link">Invite link</Label>
          <Input id="invite-link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
        </div>
        <div className="flex w-full flex-wrap gap-2">
          <Button variant="secondary" className="min-w-0 flex-1" onClick={() => void copy()}>
            <Copy aria-hidden size={20} />
            Copy invite link
          </Button>
          {canShare ? (
            <Button variant="secondary" className="min-w-0 flex-1" onClick={() => void share()}>
              <ShareNetwork aria-hidden size={20} />
              Share
            </Button>
          ) : null}
        </div>
        <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {copied ? 'Link copied.' : ''}
        </p>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>
            Players {seated}/{view.config.maxPlayers}
          </CardTitle>
          <span className="flex flex-wrap gap-1.5">
            {view.config.languages.map((code) => (
              <Badge key={code}>{languageLabel(code)}</Badge>
            ))}
          </span>
        </div>
        <ul aria-label="Seats" className="flex flex-col gap-2">
          {Array.from({ length: view.config.maxPlayers }, (_, seat) => {
            const player = view.players.find((other) => other.seat === seat)
            return (
              <li
                key={seat}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-lg border px-3',
                  player ? 'border-border bg-background' : 'border-dashed border-border text-muted-foreground',
                )}
              >
                {player ? (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        'size-2.5 shrink-0 rounded-full',
                        player.connected ? 'bg-emerald-500' : 'bg-muted-foreground/50',
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {player.nickname}
                      {player.seat === view.mySeat ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                    </span>
                    {player.seat === view.host ? <Badge>Host</Badge> : null}
                    <span className="sr-only">{player.connected ? 'Connected' : 'Offline'}</span>
                  </>
                ) : (
                  <span>Waiting for a player…</span>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      <ChallengeLobbyPanel view={view} lang={lang} storage={storage} onPropose={onChallenge} onAgree={onAgree} />

      {reconnecting ? (
        <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
          Reconnecting…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {challengeErrorText(error.code, lang) ?? error.message}
        </p>
      ) : null}

      <div className="mt-auto flex flex-col gap-2">
        {isHost ? (
          <>
            <Button size="lg" disabled={!canStart} onClick={onStart}>
              <Play aria-hidden weight="fill" size={20} />
              Start game
            </Button>
            {seated < MIN_ROOM_PLAYERS ? (
              <p className="text-center text-sm text-muted-foreground">
                Start unlocks when a second player joins.
              </p>
            ) : agreementBlock !== null ? (
              <p role="status" lang={lang} className="text-center text-sm text-muted-foreground">
                {agreementBlock}
              </p>
            ) : null}
          </>
        ) : (
          <p role="status" className="text-center text-muted-foreground">
            Waiting for {host?.nickname ?? 'the host'} to start the game…
          </p>
        )}
        <Button variant="outline" onClick={onLeave}>
          <SignOut aria-hidden size={20} />
          {isHost ? 'Close room' : 'Leave room'}
        </Button>
      </div>
    </main>
  )
}
