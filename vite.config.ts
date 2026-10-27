import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 3000,
    // Temporary demo rooms: same-origin /api (HTTP + WebSocket) to the rooms server (`bun run rooms:dev`).
    proxy: { '/api': { target: 'http://127.0.0.1:3021', ws: true } },
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    // SPA mode: static, client-only app (no SSR), required for an offline PWA shell.
    tanstackStart({ spa: { enabled: true } }),
    viteReact(),
  ],
})
