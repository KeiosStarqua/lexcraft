import { useCallback, useState } from 'react'
import { useSession } from '@/shared/auth'
import { affirmAgeOnProfile } from '../api'
import type { RoomsStorage } from '../storage'
import { isAgeAffirmed } from './logic'

/**
 * The "18 or older" tick of Friendly Bet (plan 4.2), asked once: a guest's device remembers
 * it in `localStorage`, a signed-in player's profile does as well. A soft affirmation only,
 * never a block on playing.
 */
export function useAgeAffirmation(storage: RoomsStorage): { affirmed: boolean; remember: () => void } {
  const session = useSession()
  const [stored, setStored] = useState(() => storage.age.get())
  const signedIn = session.status === 'signed-in'
  const affirmed = isAgeAffirmed({
    stored,
    profileAffirmedAt: session.status === 'signed-in' ? session.profile.ageAffirmedAt : null,
  })
  const remember = useCallback(() => {
    storage.age.set()
    setStored(true)
    if (signedIn) void affirmAgeOnProfile()
  }, [storage, signedIn])
  return { affirmed, remember }
}
