import { Link, type ErrorComponentProps } from '@tanstack/react-router'
import { UnsupportedLanguageError } from '@/core'
import { Button } from '@/shared/ui/button'
import { PageShell } from '@/shared/ui/page-shell'
import { InvalidBoardError } from './play-board'
import { PackSetupError } from './play-setup'

/** Shown when /play cannot start a game, e.g. a link with a language that has no word list or a bad board. */
export function PlayError({ error }: ErrorComponentProps) {
  const message =
    error instanceof UnsupportedLanguageError ||
    error instanceof InvalidBoardError ||
    error instanceof PackSetupError
      ? error.message
      : 'The game could not be started. Try again from New game.'
  return (
    <PageShell title="Cannot start the game" description={message}>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link to="/new-game">New game</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link to="/editor">Board editor</Link>
        </Button>
      </div>
    </PageShell>
  )
}
