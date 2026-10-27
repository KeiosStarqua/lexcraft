import { GearSix, GridFour, Play, UsersThree } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { Button } from '@/shared/ui/button'

export function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 p-6">
      <header className="flex flex-col gap-2 text-center">
        <img src="/favicon.svg" alt="" className="mx-auto size-20" />
        <h1 className="text-4xl font-semibold tracking-tight">Lexcraft</h1>
        <p className="text-muted-foreground">A customizable crossword board game. Play the standard board or design, save and share your own.</p>
      </header>
      <nav aria-label="Main" className="flex flex-col gap-3">
        <Button asChild size="lg">
          <Link to="/new-game">
            <Play aria-hidden weight="fill" size={20} />
            New game
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link to="/rooms">
            <UsersThree aria-hidden size={20} />
            Play online with a friend
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link to="/editor">
            <GridFour aria-hidden size={20} />
            Board editor
          </Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link to="/settings">
            <GearSix aria-hidden size={20} />
            Settings
          </Link>
        </Button>
      </nav>
    </main>
  )
}
