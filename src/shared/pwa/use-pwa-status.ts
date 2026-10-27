import { useEffect, useState } from 'react'

/**
 * Whether the service worker controls this page, i.e. the app shell is cached
 * and works offline. Registration happens in `register-service-worker.ts`.
 */
export function usePwaStatus() {
  const [offlineReady, setOfflineReady] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const update = () => setOfflineReady(Boolean(navigator.serviceWorker.controller))
    update()
    navigator.serviceWorker.addEventListener('controllerchange', update)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', update)
  }, [])

  return { offlineReady }
}
