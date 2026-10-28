import { useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { initialsOf } from './initials'

interface AvatarProps {
  /** Stored avatar id from the profile or a room seat; `null` shows the initials. */
  avatarId: string | null
  nickname: string
  /** Pixel size; at least 44 where it is a control, smaller for decoration. */
  size?: number
  /** `true` when the nickname is written next to the avatar, so a screen reader hears it once. */
  decorative?: boolean
  className?: string
}

/**
 * Round 1:1 avatar: the stored image when there is one and it loads, otherwise
 * the nickname's initials. Fixed width and height, so layout never jumps, and
 * the image loads lazily. It is an image named after the nickname unless
 * `decorative`.
 */
export function Avatar({ avatarId, nickname, size = 40, decorative = false, className }: AvatarProps) {
  const [failedId, setFailedId] = useState<string | null>(null)
  const showImage = avatarId !== null && failedId !== avatarId
  const accessible = decorative ? { 'aria-hidden': true as const } : { role: 'img' as const, 'aria-label': nickname }
  return (
    <span
      {...accessible}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      className={cn(
        'inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-semibold text-secondary-foreground select-none',
        className,
      )}
    >
      {showImage ? (
        <img
          src={`/api/account/avatar/${avatarId}.webp`}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
          onError={() => setFailedId(avatarId)}
        />
      ) : (
        initialsOf(nickname)
      )}
    </span>
  )
}
