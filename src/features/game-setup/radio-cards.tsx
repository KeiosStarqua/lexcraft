import { Check } from '@phosphor-icons/react'
import { useId } from 'react'

export interface RadioCardOption<T extends string> {
  readonly value: T
  readonly label: string
  readonly description?: string
}

interface RadioCardsProps<T extends string> {
  /** Id of the heading that names the group. */
  readonly labelledBy: string
  readonly options: readonly RadioCardOption<T>[]
  readonly value: T | null
  readonly onChange: (value: T) => void
}

/**
 * A single-choice list of tappable cards. Native radio inputs give the group
 * its keyboard behavior (arrows move and select, Tab leaves); each card is at
 * least 44px tall and the selection shows a check mark, not colour alone.
 */
export function RadioCards<T extends string>({ labelledBy, options, value, onChange }: RadioCardsProps<T>) {
  const name = useId()
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-col gap-2">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <label
            key={option.value}
            className="relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-background p-3 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">{option.label}</span>
              {option.description ? (
                <span className="text-sm text-muted-foreground">{option.description}</span>
              ) : null}
            </span>
            <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
              {selected ? <Check weight="bold" size={18} /> : null}
            </span>
          </label>
        )
      })}
    </div>
  )
}
