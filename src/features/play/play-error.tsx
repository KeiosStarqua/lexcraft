import { Link, type ErrorComponentProps } from '@tanstack/react-router'
import { UnsupportedLanguageError } from '@/core'
import { Button } from '@/shared/ui/button'
import { PageShell } from '@/shared/ui/page-shell'

/** Shown when /play cannot start a game, e.g. a link with a language that has no word list. */
export function PlayError({ error }: ErrorComponentProps) {
  const message =
    error instanceof UnsupportedLanguageError
      ? error.message
      : 'The game could not be started. Try again from New game.'
  return (
    <PageShell title="Cannot start the game" description={message}>
      <Button asChild size="lg" className="self-start">
        <Link to="/new-game">New game</Link>
      </Button>
    </PageShell>
  )
}
