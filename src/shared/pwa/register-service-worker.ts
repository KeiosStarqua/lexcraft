/** Registers the offline service worker (production builds only). */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const register = (): void => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('Service worker registration failed', error)
    })
  }
  // The root route runs this in an effect, which can happen after `load` already fired
  // (SPA hydration); waiting for a `load` that never comes would skip registration.
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
