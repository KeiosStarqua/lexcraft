import { MAX_NICKNAME_LENGTH } from '@/core'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'

interface NicknameFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  error?: string | null
  autoFocus?: boolean
}

/** The only "sign-in": a nickname (Q7: say so, no personal data is collected). */
export function NicknameField({ id, value, onChange, error, autoFocus }: NicknameFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Nickname</Label>
      <Input
        id={id}
        value={value}
        maxLength={MAX_NICKNAME_LENGTH}
        autoComplete="nickname"
        autoCapitalize="words"
        autoFocus={autoFocus}
        placeholder="Your name at the table"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        No personal data needed. Only a nickname.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
