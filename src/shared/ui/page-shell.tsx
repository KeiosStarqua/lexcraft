import { ArrowLeft } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Button } from './button'

interface PageShellProps {
  title: string
  description?: string
  children: ReactNode
}

/** Standard page frame for non-game screens: back link, title, content. */
export function PageShell({ title, description, children }: PageShellProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
      <header className="flex flex-col gap-2">
        <Button asChild variant="ghost" className="-ml-3 self-start">
          <Link to="/">
            <ArrowLeft aria-hidden size={20} />
            Home
          </Link>
        </Button>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </header>
      {children}
    </main>
  )
}
