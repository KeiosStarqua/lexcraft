import { useQuery } from '@tanstack/react-query'
import type { AvatarId } from '@/core'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import type { Lang } from '@/features/account/lang'
import { fill } from '@/features/account/copy'
import { fetchStockAvatars } from './avatar-api'
import { Avatar } from './avatar'
import { avatarCopyFor } from './copy'

export const STOCK_QUERY_KEY = ['avatar', 'stock'] as const

const stockQuery = {
  queryKey: STOCK_QUERY_KEY,
  queryFn: ({ signal }: { signal: AbortSignal }) => fetchStockAvatars(fetch, signal),
  staleTime: 5 * 60_000,
  retry: false,
}

interface StockPickerProps {
  lang: Lang
  current: string | null
  disabled: boolean
  onPick: (id: AvatarId) => void
}

/** The ready-made avatars in the house style: no photo, no quota, always available while the service is up. */
export function StockPicker({ lang, current, disabled, onPick }: StockPickerProps) {
  const copy = avatarCopyFor(lang)
  const query = useQuery(stockQuery)
  return (
    <Card>
      <CardTitle>{copy.stockTitle}</CardTitle>
      <CardDescription>{copy.stockHelp}</CardDescription>
      {query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.stockLoading}
        </p>
      ) : null}
      {query.data === null ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-sm text-destructive">
            {copy.stockFailed}
          </p>
          <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
            {copy.retry}
          </Button>
        </div>
      ) : null}
      {query.data ? (
        <ul className="grid grid-cols-4 gap-3">
          {query.data.map((id, index) => (
            <li key={id} className="flex justify-center">
              <button
                type="button"
                disabled={disabled}
                aria-label={fill(copy.stockItem, { n: index + 1 })}
                aria-pressed={current === id}
                onClick={() => onPick(id)}
                className="inline-flex size-16 items-center justify-center rounded-full outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2"
              >
                <Avatar avatarId={id} nickname="" size={64} decorative />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  )
}
