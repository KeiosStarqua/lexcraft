import { Outlet, useChildMatches } from '@tanstack/react-router'
import { RoomsPage } from './rooms-page'

/**
 * `/rooms` is the parent of `/rooms/$code` (file routes `rooms.tsx` and
 * `rooms.$code.tsx`): it shows the Rooms screen itself and hands over to the
 * room page when a code is in the URL.
 */
export function RoomsLayout() {
  const inRoom = useChildMatches({ select: (matches) => matches.length > 0 })
  return inRoom ? <Outlet /> : <RoomsPage />
}
