import { useState, type FormEvent } from 'react'
import { devSignIn, useSetSession } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { copyFor } from './copy'
import type { Lang } from './lang'

/** `bun run account:dev` only (the route behind it exists only with LEXCRAFT_DEV=1). Mounted under `import.meta.env.DEV`, so it is not in production builds. */
export function DevSignIn({ lang }: { lang: Lang }) {
  const copy = copyFor(lang)
  const setSession = useSetSession()
  const [name, setName] = useState('Minh')
  const [failed, setFailed] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = await devSignIn(name)
    if (result.ok) setSession({ kind: 'signed-in', profile: result.value })
    else setFailed(true)
  }

  return (
    <Card>
      <CardTitle>{copy.devSignInTitle}</CardTitle>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dev-sign-in-name">{copy.devSignInName}</Label>
          <Input id="dev-sign-in-name" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <Button type="submit" variant="secondary" className="self-start">
          {copy.devSignInButton}
        </Button>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {failed ? copy.devSignInFailed : ''}
        </p>
      </form>
    </Card>
  )
}
