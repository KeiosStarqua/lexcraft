import { Handshake } from '@phosphor-icons/react'
import type { RoomView } from '@/core'
import type { Lang } from '@/features/account/lang'
import { copyFor } from './copy'
import { rewardReminder } from './logic'

/**
 * The Friendly Bet line after the game (plan 4.2): who treats whom, a tie, or "no winner,
 * the agreement does not apply". Shown on both phones from the same `RoomView`. It never
 * asks whether the treat happened. Nothing for plain Friendly.
 */
export function ResultReminder({ view, lang, className }: { view: RoomView; lang: Lang; className?: string }) {
  const text = rewardReminder(view, lang)
  if (text === null) return null
  return (
    <section aria-label={copyFor(lang).reminderTitle} lang={lang} className={className}>
      <p role="status" className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-base font-medium">
        <Handshake aria-hidden size={24} className="mt-0.5 shrink-0" />
        <span>{text}</span>
      </p>
    </section>
  )
}
