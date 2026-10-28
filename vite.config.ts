import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 3000,
    // Same-origin /api in dev, split like Caddy in production. The specific account prefixes come first
    // (Vite takes the first match): sign-in and profile go to the account service (`bun run account:dev`,
    // 3022); everything else under /api is the temporary demo rooms server (`bun run rooms:dev`, HTTP + WebSocket).
    proxy: {
      '/api/auth': { target: 'http://127.0.0.1:3022' },
      '/api/account': { target: 'http://127.0.0.1:3022' },
      '/api': { target: 'http://127.0.0.1:3021', ws: true },
    },
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    // SPA mode: static, client-only app (no SSR), required for an offline PWA shell.
    tanstackStart({ spa: { enabled: true } }),
    viteReact(),
  ],
})
