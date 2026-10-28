import type { RoomView } from '@/core'
import { Avatar } from '@/features/avatar/avatar'
import { cn } from '@/shared/lib/cn'
import { Badge } from '@/shared/ui/badge'

/** Seat avatars are decoration next to the nickname: 32 px inside a 44 px row, so a seat never changes height. */
const SEAT_AVATAR_SIZE = 32

/**
 * The seat list of the lobby (S2): one row per seat with the avatar (initials
 * when the player has none), nickname, host badge and a connection dot. Rows
 * have a fixed minimum height and the avatar a fixed size, so an image loading
 * later never moves the layout.
 */
export function LobbySeats({ view }: { view: RoomView }) {
  return (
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
                <Avatar avatarId={player.avatar} nickname={player.nickname} size={SEAT_AVATAR_SIZE} decorative />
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
  )
}
