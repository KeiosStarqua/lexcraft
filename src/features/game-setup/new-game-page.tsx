import { Check } from '@phosphor-icons/react'
import { useForm } from '@tanstack/react-form'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'
import { decodePlayableBoardShare, defaultPlayerName, getRulePack, listRulePacks, type PackId } from '@/core'
import { cn } from '@/shared/lib/cn'
import { BoardPreview, BoardSizeField, boardHash } from '@/shared/board'
import { gameDictionaryQueryOptions } from '@/shared/dictionaries'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { PageShell } from '@/shared/ui/page-shell'
import { languagesQueryOptions } from './languages-query'
import { buildPlaySearch } from './play-search'
import { RadioCards } from './radio-cards'
import { applyMode, defaultSetupValues, setupSchema } from './setup-schema'

const route = getRouteApi('/new-game')

/** Value of the "plain board" choice next to a mode's presets (a preset id is never empty). */
const SIZE_CHOICE = 'size'

function errorText(errors: readonly unknown[]): string {
  return errors
    .map((error) => (typeof error === 'string' ? error : (error as { message?: string } | undefined)?.message))
    .filter(Boolean)
    .join(', ')
}

export function NewGamePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: languages } = useSuspenseQuery(languagesQueryOptions)
  const { mode, puzzle, board: boardPayload } = route.useSearch()
  const packs = useMemo(() => listRulePacks(), [])
  // A custom board from the editor replaces the size picker (modes with an editable board).
  const custom = useMemo(
    () => (boardPayload === undefined ? null : decodePlayableBoardShare(boardPayload)),
    [boardPayload],
  )
  const customBoard = custom?.ok ? custom.board : null

  const form = useForm({
    defaultValues: defaultSetupValues(mode, puzzle),
    validators: { onMount: setupSchema, onChange: setupSchema },
    onSubmit: async ({ value }) => {
      const caps = getRulePack(value.mode).capabilities
      const usesCustom = caps.board === 'editable' && customBoard !== null && boardPayload !== undefined
      // Load (and cache) the word lists before leaving setup, only when the player picks the languages.
      if (caps.languages === 'player-chosen') {
        await queryClient.ensureQueryData(gameDictionaryQueryOptions(value.languages))
      }
      return navigate({
        to: '/play',
        search: buildPlaySearch(
          value,
          usesCustom ? { payload: boardPayload, width: customBoard.width, height: customBoard.height } : null,
        ),
      })
    },
  })

  const moveFormToMode = (next: PackId, preselectedPreset?: string) => {
    const values = applyMode(form.state.values, next, preselectedPreset)
    form.setFieldValue('mode', values.mode)
    form.setFieldValue('playerCount', values.playerCount)
    form.setFieldValue('languages', values.languages)
    form.setFieldValue('presetId', values.presetId)
  }

  // The URL is the source of truth for the mode: back/forward and links update the form.
  useEffect(() => {
    if (form.state.values.mode !== mode) moveFormToMode(mode, puzzle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, puzzle])

  const selectMode = (next: PackId) => {
    if (next === form.state.values.mode) return
    moveFormToMode(next)
    void navigate({ to: '/new-game', search: (prev) => ({ ...prev, mode: next, puzzle: undefined }), replace: true })
  }

  return (
    <PageShell title="New game" description="Choose a mode, who plays and the board.">
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <Card>
          <CardTitle id="mode-heading">Mode</CardTitle>
          <form.Subscribe selector={(state) => state.values.mode}>
            {(current) => (
              <RadioCards
                labelledBy="mode-heading"
                value={current}
                onChange={selectMode}
                options={packs.map((pack) => ({
                  value: pack.id,
                  label: pack.capabilities.label,
                  description: pack.capabilities.summary,
                }))}
              />
            )}
          </form.Subscribe>
        </Card>

        <form.Subscribe selector={(state) => state.values.mode}>
          {(current) => {
            const caps = getRulePack(current).capabilities
            const { min, max } = caps.players
            const counts = Array.from({ length: max - min + 1 }, (_, i) => min + i)
            const presetOptions = caps.boardPresets.map((preset) => ({ value: preset.id, label: preset.label }))
            return (
              <>
                <Card>
                  <CardTitle id="players-heading">{min === max ? 'Player' : 'Players'}</CardTitle>
                  <CardDescription>
                    {min === max
                      ? 'This mode is played solo.'
                      : `Solo, or pass-and-play on this device (${min}–${max}).`}
                  </CardDescription>
                  {min === max ? null : (
                    <form.Field name="playerCount">
                      {(field) => (
                        <div
                          role="radiogroup"
                          aria-labelledby="players-heading"
                          className="grid gap-2"
                          style={{ gridTemplateColumns: `repeat(${counts.length}, minmax(0, 1fr))` }}
                        >
                          {counts.map((count) => (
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
                  )}
                  <form.Subscribe selector={(state) => state.values.playerCount}>
                    {(count) => (
                      <div className="flex flex-col gap-3">
                        {Array.from({ length: Math.min(count, max) }, (_, index) => (
                          <form.Field key={index} name={`playerNames[${index}]`}>
                            {(field) => (
                              <div className="flex flex-col gap-1.5">
                                <Label htmlFor={`player-${index}`}>
                                  {min === max ? 'Your name' : `Player ${index + 1} name`}
                                </Label>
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

                {caps.languages === 'player-chosen' ? (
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
                              {errorText(field.state.meta.errors)}
                            </p>
                          ) : null}
                        </>
                      )}
                    </form.Field>
                  </Card>
                ) : null}

                {caps.board === 'preset-only' ? (
                  <Card>
                    <CardTitle id="board-heading">Puzzle</CardTitle>
                    <CardDescription>
                      The puzzle sets the board{caps.languages === 'puzzle-defined' ? ' and the language' : ''}.
                      {customBoard ? ' Your custom board is not used in this mode.' : ''}
                    </CardDescription>
                    <form.Field name="presetId">
                      {(field) =>
                        presetOptions.length > 0 ? (
                          <RadioCards
                            labelledBy="board-heading"
                            options={presetOptions}
                            value={field.state.value}
                            onChange={(id) => field.handleChange(id)}
                          />
                        ) : (
                          <p role="alert" className="text-sm text-destructive">
                            {errorText(field.state.meta.errors) || 'No puzzles are available for this mode yet.'}
                          </p>
                        )
                      }
                    </form.Field>
                  </Card>
                ) : customBoard && boardPayload !== undefined ? (
                  <Card>
                    <CardTitle id="board-heading">Custom board</CardTitle>
                    <CardDescription>
                      {customBoard.width}×{customBoard.height} board from the board editor.
                    </CardDescription>
                    <BoardPreview board={customBoard} className="max-w-xs self-center" />
                    <div className="flex flex-wrap gap-2">
                      <Button asChild variant="outline">
                        <Link to="/editor" hash={boardHash(boardPayload)}>
                          Edit board
                        </Link>
                      </Button>
                      <Button asChild variant="ghost">
                        <Link to="/new-game" search={{ mode: current }}>
                          Use a standard board
                        </Link>
                      </Button>
                    </div>
                  </Card>
                ) : (
                  <>
                    {custom && !custom.ok ? (
                      <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">
                        The board link cannot be used: {custom.error}. Pick a standard board below or open the board
                        editor.
                      </p>
                    ) : null}
                    <Card>
                      <CardTitle id="board-heading">{presetOptions.length > 0 ? 'Board' : 'Board size'}</CardTitle>
                      <CardDescription>
                        {presetOptions.length > 0
                          ? 'Use the mode’s own layout, or a plain board of any size from 5 to 25.'
                          : 'Default 15×15. Width and height can each be 5 to 25.'}
                      </CardDescription>
                      {presetOptions.length > 0 ? (
                        <form.Field name="presetId">
                          {(field) => (
                            <RadioCards
                              labelledBy="board-heading"
                              options={[...presetOptions, { value: SIZE_CHOICE, label: 'Plain board, choose size' }]}
                              value={field.state.value ?? SIZE_CHOICE}
                              onChange={(id) => field.handleChange(id === SIZE_CHOICE ? null : id)}
                            />
                          )}
                        </form.Field>
                      ) : null}
                      <form.Subscribe
                        selector={(state) => [state.values.presetId, state.values.width, state.values.height] as const}
                      >
                        {([presetId, width, height]) =>
                          presetId === null ? (
                            <BoardSizeField
                              width={width}
                              height={height}
                              onChange={(next) => {
                                form.setFieldValue('width', next.width)
                                form.setFieldValue('height', next.height)
                              }}
                            />
                          ) : null
                        }
                      </form.Subscribe>
                    </Card>
                  </>
                )}
              </>
            )
          }}
        </form.Subscribe>

        <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting, state.values.mode] as const}>
          {([canSubmit, isSubmitting, current]) => (
            <Button type="submit" size="lg" disabled={!canSubmit || isSubmitting}>
              {isSubmitting
                ? getRulePack(current).capabilities.languages === 'player-chosen'
                  ? 'Loading word lists…'
                  : 'Starting…'
                : 'Start game'}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </PageShell>
  )
}
