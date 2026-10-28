import { GearSix, GridFour, Play, UsersThree } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { listRulePacks } from '@/core'
import { AccountChip } from '@/features/account'
import { Button } from '@/shared/ui/button'

export function HomePage() {
  const packs = listRulePacks()
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 p-6">
      <header className="flex flex-col gap-2 text-center">
        <img src="/favicon.svg" alt="" className="mx-auto size-20" />
        <h1 className="text-4xl font-semibold tracking-tight">Lexcraft</h1>
        <p className="text-muted-foreground">A customizable crossword board game. Play the standard board or design, save and share your own.</p>
        <AccountChip className="mx-auto mt-2" />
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
      <section aria-labelledby="modes-heading" className="flex flex-col gap-3">
        <h2 id="modes-heading" className="text-sm font-medium text-muted-foreground">
          Game modes
        </h2>
        <ul className="flex flex-col gap-2">
          {packs.map((pack) => (
            <li key={pack.id}>
              <Link
                to="/new-game"
                search={{ mode: pack.id }}
                className="flex min-h-11 flex-col justify-center rounded-lg border border-border bg-card px-4 py-2 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span className="font-medium">{pack.capabilities.label}</span>
                <span className="text-sm text-muted-foreground">{pack.capabilities.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
