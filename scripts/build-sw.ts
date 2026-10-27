/**
 * Generates dist/client/sw.js (Workbox) after `vite build`: precaches the
 * whole static client build so the app shell works offline. The app is an SPA
 * (TanStack Start SPA mode), so every navigation falls back to _shell.html,
 * except `/api/*` (rooms server).
 */
import { generateSW } from 'workbox-build'

const { count, size, warnings } = await generateSW({
  globDirectory: 'dist/client',
  globPatterns: ['**/*.{html,js,css,svg,png,webmanifest,woff2,txt}'],
  // `txt` precaches the offline word lists (public/dictionaries, ~1.9 MB for en).
  // Phaser is ~1.2 MB minified; raise the 2 MiB default for headroom.
  maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
  swDest: 'dist/client/sw.js',
  navigateFallback: '/_shell.html',
  // The rooms API (/api/*) is never the app shell and never cached (temporary demo rooms).
  navigateFallbackDenylist: [/^\/api\//],
  cleanupOutdatedCaches: true,
  clientsClaim: true,
  skipWaiting: true,
})

for (const warning of warnings) console.warn(warning)
console.log(`[sw] precached ${count} files, ${(size / 1024).toFixed(0)} KiB`)
process.exit(0)
