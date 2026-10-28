import { SettingsAccountCard } from '@/features/account'
import { usePwaStatus } from '@/shared/pwa/use-pwa-status'
import { Badge } from '@/shared/ui/badge'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { PageShell } from '@/shared/ui/page-shell'

/** Stub. Real preferences are added as features need them. */
export function SettingsPage() {
  const { offlineReady } = usePwaStatus()

  return (
    <PageShell title="Settings" description="Preferences will appear here.">
      <SettingsAccountCard />
      <Card>
        <CardTitle>Offline</CardTitle>
        <CardDescription>
          Lexcraft installs as an app and keeps working without a connection once loaded.
        </CardDescription>
        <Badge className="self-start">{offlineReady ? 'Ready to use offline' : 'Not cached yet'}</Badge>
      </Card>
      <Card>
        <CardTitle>Preferences</CardTitle>
        <CardDescription>Stub: no options yet.</CardDescription>
      </Card>
    </PageShell>
  )
}
