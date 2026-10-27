import { Check } from '@phosphor-icons/react'
import { useForm } from '@tanstack/react-form'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { defaultPlayerName, MAX_PLAYERS, MIN_PLAYERS } from '@/core'
import { cn } from '@/shared/lib/cn'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { PageShell } from '@/shared/ui/page-shell'
import { BoardSizeField } from './board-size-field'
import { languagesQueryOptions } from './languages-query'
import { defaultSetupValues, setupSchema } from './setup-schema'

const PLAYER_COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

export function NewGamePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: languages } = useSuspenseQuery(languagesQueryOptions)

  const form = useForm({
    defaultValues: defaultSetupValues,
    validators: { onChange: setupSchema },
    onSubmit: async ({ value }) => {
      const names = value.playerNames
        .slice(0, value.playerCount)
        .map((name, index) => name.trim() || defaultPlayerName(index))
      // Load (and cache) the word lists before leaving setup.
      await queryClient.ensureQueryData(gameDictionaryQueryOptions(value.languages))
      return navigate({ to: '/play', search: { names, languages: value.languages, width: value.width, height: value.height } })
    },
  })

  return (
    <PageShell title="New game" description="Choose who plays, the language(s) and the board size.">
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <Card>
          <CardTitle id="players-heading">Players</CardTitle>
          <CardDescription>Solo, or pass-and-play on this device (1–4).</CardDescription>
          <form.Field name="playerCount">
            {(field) => (
              <div role="radiogroup" aria-labelledby="players-heading" className="grid grid-cols-4 gap-2">
                {PLAYER_COUNTS.map((count) => (
                  <Button
                    key={count}
                    type="button"
                    role="radio"
                    aria-checked={field.state.value === count}
                    variant={field.state.value === count ? 'default' : 'outline'}
                    onClick={() => field.handleChange(count)}
                  >
                    {count}
                  </Button>
                ))}
              </div>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.playerCount}>
            {(count) => (
              <div className="flex flex-col gap-3">
                {Array.from({ length: count }, (_, index) => (
                  <form.Field key={index} name={`playerNames[${index}]`}>
                    {(field) => (
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor={`player-${index}`}>Player {index + 1} name</Label>
                        <Input
                          id={`player-${index}`}
                          value={field.state.value}
                          placeholder={defaultPlayerName(index)}
                          maxLength={24}
                          autoComplete="off"
                          onBlur={field.handleBlur}
                          onChange={(event) => field.handleChange(event.target.value)}
                        />
                      </div>
                    )}
                  </form.Field>
                ))}
              </div>
            )}
          </form.Subscribe>
        </Card>

        <Card>
          <CardTitle id="languages-heading">Language</CardTitle>
          <CardDescription>
            Pick one or more. A word counts if it is in any chosen language. Word lists work offline.
          </CardDescription>
          <form.Field name="languages">
            {(field) => (
              <>
                <div role="group" aria-labelledby="languages-heading" className="flex flex-wrap gap-2">
                  {languages.map((language) => {
                    const selected = field.state.value.includes(language.code)
                    return (
                      <Button
                        key={language.code}
                        type="button"
                        aria-pressed={selected}
                        variant={selected ? 'default' : 'outline'}
                        className={cn('gap-1.5')}
                        onClick={() =>
                          field.handleChange(
                            selected
                              ? field.state.value.filter((code) => code !== language.code)
                              : [...field.state.value, language.code],
                          )
                        }
                      >
                        {selected ? <Check aria-hidden weight="bold" size={16} /> : null}
                        {language.nativeLabel}
                      </Button>
                    )
                  })}
                </div>
                {field.state.meta.errors.length > 0 ? (
                  <p role="alert" className="text-sm text-destructive">
                    {field.state.meta.errors.map((error) => (typeof error === 'string' ? error : error?.message)).join(', ')}
                  </p>
                ) : null}
              </>
            )}
          </form.Field>
        </Card>

        <Card>
          <CardTitle id="board-heading">Board size</CardTitle>
          <CardDescription>Default 15×15. Width and height can each be 5 to 25.</CardDescription>
          <form.Subscribe selector={(state) => [state.values.width, state.values.height] as const}>
            {([width, height]) => (
              <BoardSizeField
                width={width}
                height={height}
                onChange={(next) => {
                  form.setFieldValue('width', next.width)
                  form.setFieldValue('height', next.height)
                }}
              />
            )}
          </form.Subscribe>
        </Card>

        <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting] as const}>
          {([canSubmit, isSubmitting]) => (
            <Button type="submit" size="lg" disabled={!canSubmit || isSubmitting}>
              {isSubmitting ? 'Loading word lists…' : 'Start game'}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </PageShell>
  )
}
