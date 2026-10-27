# Deploying Lexcraft

The demo is a static, client-only PWA (`dist/client`, see `DESIGN.md`) served by nginx (stack `lexcraft`). A second, **temporary** stack `lexcraft-rooms` runs the demo rooms server for the Beer House pilot (`docs/plans/2026-10-27-demo-room-join.md`). Local play never needs it; the PWA works without it.

## Shape (chosen)

- **Host:** OpfaOS EC2 (`i-06f2143b75567e68f`, `t4g.large`, linux/arm64, Elastic IP `52.221.30.100`). No new AWS resources.
- **Runtime:** one container, `nginx:1.28.0-alpine`, serving `dist/client` baked into the image `lexcraft-web`. Read-only root filesystem, 64 MiB memory cap. Chosen over a Caddy-in-container or Node server because the build is `COPY` only (no emulated `RUN` steps for linux/arm64) and the footprint is a few MiB.
- **Stack:** Komodo stack `lexcraft` on server `opfaos`, compose `deploy/lexcraft.compose.yaml`, managed with `opfa-deploy komodo deploy` (image loaded locally, never pulled).
- **Port:** container `80` published on `127.0.0.1:3020` only. Nothing is opened in the security group.
- **Rooms stack (temporary):** Komodo stack `lexcraft-rooms` on server `opfaos`, compose `deploy/rooms.compose.yaml`, image `lexcraft-rooms` (`oven/bun:1.4.4-alpine` + the `bun build server/main.ts --target=bun` bundle + `public/dictionaries`, built by `deploy/rooms.Dockerfile`, `COPY` only). Non-root (uid 1000), read-only root filesystem, all capabilities dropped, 128 MiB cap, no secrets. Container `3021` published on `127.0.0.1:3021` only. Env: `ALLOWED_ORIGINS=https://lexcraft.openfarmgroup.com`, `DICTIONARY_DIR=/app/dictionaries`. Health: `GET /api/healthz` -> `ok`. Rooms live in memory. The server entrypoint `server/main.ts` comes from plan unit R2.
- **Edge:** host Caddy terminates TLS. Site file `/etc/caddy/sites/lexcraft.caddy` (source `deploy/caddy/lexcraft.caddy`): `lexcraft.openfarmgroup.com` with `encode gzip`, `/api/*` -> `reverse_proxy 127.0.0.1:3021` (rooms HTTP and WebSocket upgrade), everything else -> `reverse_proxy 127.0.0.1:3020` (PWA). Same pattern as `kon.caddy`. The main Caddyfile and other sites are not touched.
- **Port claims:** `3020` (PWA) and `3021` (rooms) on `127.0.0.1`. `3021` was checked free on OpfaOS on 2026-10-27 (`ss -ltn` over SSH, read-only) and absent from `opfa-aws-manage/resources/ec2.md`. That file lives in another repo; Keios adds the claim there (see "Port claim note" below).
- **DNS:** Cloudflare zone `openfarmgroup.com`, A `lexcraft` -> `52.221.30.100`, proxied (same as `kon`, `os`, `langfuse`). Managed by `scripts/ensure-dns.sh` with the `cf` CLI.
- **Health:** `https://lexcraft.openfarmgroup.com/healthz` (nginx returns `ok`) and `https://lexcraft.openfarmgroup.com/api/healthz` (rooms returns `ok`). Inside the host: `http://127.0.0.1:3020/healthz`, `http://127.0.0.1:3021/api/healthz`.
- **Caching:** hashed `/assets/*` are immutable; `sw.js`, `manifest.webmanifest`, and the app shell are `no-cache` so the service worker updates. Unknown paths fall back to `/_shell.html`, like the Workbox `navigateFallback`.

## Deploy

Standing rule: after each meaningful change that ships in the PWA (features, fixes) is committed on main, redeploy with `./deploy.sh -y`. Skip only when Keios says so or the change is docs-only or otherwise leaves `dist/client` unchanged. Commit first: the build uses the working tree, but the release tag lands on `HEAD`.

```bash
./deploy.sh --dry-run   # prints the plan for both stacks, then opfa-deploy plan; deploys nothing
./deploy.sh -y          # canonical path: build, ship, Komodo deploy (both stacks), DNS, Caddy, health
```

`-y` skips the dirty-tree confirmation that `opfa-deploy` otherwise asks for. `deploy.sh` exits 2 on a bad argument, 3 when `opfa-deploy` is missing, and otherwise returns the `opfa-deploy` exit code (non-zero = failed). On success it prints the URLs to check: `/healthz`, `/`, `/play`.

`deploy.sh` calls `opfa-deploy deploy lexcraft`, which runs `scripts/komodo-deploy.sh` (one `opfa-deploy` target, two Komodo stacks, deployed with two `komodo deploy` calls because `opfa-deploy` takes one stack per call; nothing is reimplemented):

1. `bun install --frozen-lockfile`, `bun run typecheck`, `bun run build` on the laptop.
2. **Rooms stack first**, so the Caddy `/api` route never points at nothing: `bun build server/main.ts --target=bun --outfile dist/rooms/main.js`, then `opfa-deploy komodo check`, `opfa-deploy image ship lexcraft-rooms:r-<12 hex> --server opfaos --platform linux/arm64`, and `opfa-deploy komodo deploy lexcraft-rooms --local-image` with an in-host health check on `127.0.0.1:3021/api/healthz`. The tag is a hash of the bundle, word lists, rooms Dockerfile and compose file, not the release version.
3. **Static stack:** `opfa-deploy komodo check`, `opfa-deploy image ship lexcraft-web:<tag> ...` (tag is the CalVer release version), `opfa-deploy komodo deploy lexcraft --local-image` with an in-host health check on `127.0.0.1:3020/healthz`.
4. `scripts/ensure-dns.sh` creates or fixes the Cloudflare record (idempotent).
5. `scripts/install-caddy-site.sh` installs the Caddy site (the `/api/*` split), validates, reloads (restores the previous file if validation fails).
6. `opfa-deploy` polls the public health URL (`/healthz`), then tags the release.

### Rooms redeploy rule

Redeploying `lexcraft-rooms` ends every live game (rooms are in memory). **Do not redeploy it while a table is mid-game; do it outside venue hours.** PWA-only redeploys do not touch it: with `LEXCRAFT_ROOMS=auto` (default) `komodo-deploy.sh` redeploys rooms only when the hash tag of its inputs is not already the image of the running `lexcraft-rooms` container, so a change under `src/` that does not alter the bundle, word lists or deploy files leaves it running. A change to `server/`, `src/core/` (the bundle imports it), `public/dictionaries/` or `deploy/rooms.*` does redeploy it. Override with `LEXCRAFT_ROOMS=force` (always redeploy) or `LEXCRAFT_ROOMS=skip` (never; `/api` answers 502 until it is deployed). Check what runs: `ssh opfaos 'sudo docker ps --filter name=lexcraft-rooms --format "{{.Image}} {{.Status}}"'`; logs: `ssh opfaos 'sudo docker logs --tail 50 lexcraft-rooms'`.

### Rollback and removal

- Rollback to the previous rooms build: check out that commit and run `LEXCRAFT_ROOMS=force ./deploy.sh -y`, or ship an older tag with `DEPLOY_ROOMS_TAG`.
- Take the feature offline without touching the PWA: remove the `handle /api/*` block from `deploy/caddy/lexcraft.caddy`, run `bash scripts/install-caddy-site.sh`, and `opfa-deploy komodo remove lexcraft-rooms -y`. Static app and local play keep working.
- Full removal checklist: plan section 12.3 (includes `deploy/rooms.*` and releasing port `3021`).

### Port claim note (for Keios to add to `ec2.md`)

> Lexcraft rooms (temporary demo): Komodo stack `lexcraft-rooms`, container `lexcraft-rooms`, `127.0.0.1:3021` -> 3021, image `lexcraft-rooms:r-<hash>` (`oven/bun:1.4.4-alpine`, linux/arm64), `mem_limit` 128m. Caddy `sites/lexcraft.caddy` now splits `/api/*` -> `127.0.0.1:3021`, rest -> `127.0.0.1:3020`. No security-group change; no secrets. Checked free 2026-10-27 (`ss -ltn` on OpfaOS listed 3000, 3001, 3003, 3011, 3012, 3014, 3020, 3030, 4000, 4001, 8080, 8200 and others on 127.0.0.1; no 3021).

## Requirements

- `opfa-deploy` on `PATH` (`pnpm --dir tools/opfa-deploy install-local` in `opfa-aws-manage`) and a Komodo key (`opfa-deploy komodo setup`).
- SSH alias `opfaos` (user `ec2-user`, passwordless `sudo`), Docker with buildx on the laptop.
- `cf` signed in with `dns_records:edit` on `openfarmgroup.com`, and `jq`.
- No secrets exist for either stack. Nothing sensitive is committed or sent to Komodo.

## Notes

- Always redeploy with `./deploy.sh`. The compose files use `pull_policy: never` and Komodo prunes the `latest` tag after a deploy, so a plain `komodo deploy` or a stack rebuild without a fresh `image ship` can fail to find the image. A running container is unaffected; `restart: unless-stopped` reuses it.
- `scripts/komodo-deploy.sh` stops with exit 4 when `server/main.ts` does not exist yet (before plan unit R2 lands) unless `LEXCRAFT_ROOMS=skip`.
- The Cloudflare zone setting for WebSockets could not be read with the DNS-scoped `cf` token (403). Cloudflare documents WebSockets as on by default for proxied hostnames, with a 100 s idle timeout on non-Enterprise plans; the rooms server sends a heartbeat every 25 s to stay inside it. The real `wss://` upgrade is checked in plan unit R6. If it fails, the plan's SSE + POST fallback applies.
- A laptop resolver may cache NXDOMAIN right after the first DNS record is created, so the public health poll at the end of the first deploy can time out (exit 5) although the site is up. Check with `dig @1.1.1.1`, then tag by hand: `opfa-deploy release --repo . --module lexcraft --scheme calver --new-module -y`.
- The service worker only works over HTTPS; Cloudflare plus Caddy provide it.
- Dictionaries and board sharing are Open in `DESIGN.md`. The only backend is the temporary rooms server, kept as its own stack so a PWA redeploy never ends a game.
