# Deploying Lexcraft

The demo is a static, client-only PWA (`dist/client`, see `DESIGN.md`). It needs no backend, so the deploy is a static file server, not an app server.

## Shape (chosen)

- **Host:** OpfaOS EC2 (`i-06f2143b75567e68f`, `t4g.large`, linux/arm64, Elastic IP `52.221.30.100`). No new AWS resources.
- **Runtime:** one container, `nginx:1.28.0-alpine`, serving `dist/client` baked into the image `lexcraft-web`. Read-only root filesystem, 64 MiB memory cap. Chosen over a Caddy-in-container or Node server because the build is `COPY` only (no emulated `RUN` steps for linux/arm64) and the footprint is a few MiB.
- **Stack:** Komodo stack `lexcraft` on server `opfaos`, compose `deploy/lexcraft.compose.yaml`, managed with `opfa-deploy komodo deploy` (image loaded locally, never pulled).
- **Port:** container `80` published on `127.0.0.1:3020` only. Nothing is opened in the security group.
- **Edge:** host Caddy terminates TLS. Site file `/etc/caddy/sites/lexcraft.caddy` (source `deploy/caddy/lexcraft.caddy`): `lexcraft.openfarmgroup.com` -> `reverse_proxy 127.0.0.1:3020`, `encode gzip`. Same pattern as `kon.caddy`. The main Caddyfile and other sites are not touched.
- **DNS:** Cloudflare zone `openfarmgroup.com`, A `lexcraft` -> `52.221.30.100`, proxied (same as `kon`, `os`, `langfuse`). Managed by `scripts/ensure-dns.sh` with the `cf` CLI.
- **Health:** `https://lexcraft.openfarmgroup.com/healthz` (nginx returns `ok`). Inside the host: `http://127.0.0.1:3020/healthz`.
- **Caching:** hashed `/assets/*` are immutable; `sw.js`, `manifest.webmanifest`, and the app shell are `no-cache` so the service worker updates. Unknown paths fall back to `/_shell.html`, like the Workbox `navigateFallback`.

## Deploy

Standing rule: after each meaningful change that ships in the PWA (features, fixes) is committed on main, redeploy with `./deploy.sh -y`. Skip only when Keios says so or the change is docs-only or otherwise leaves `dist/client` unchanged. Commit first: the build uses the working tree, but the release tag lands on `HEAD`.

```bash
./deploy.sh --dry-run   # opfa-deploy plan, deploys nothing
./deploy.sh -y          # canonical path: build, ship, Komodo deploy, DNS, Caddy, health
```

`-y` skips the dirty-tree confirmation that `opfa-deploy` otherwise asks for. `deploy.sh` exits 2 on a bad argument, 3 when `opfa-deploy` is missing, and otherwise returns the `opfa-deploy` exit code (non-zero = failed). On success it prints the URLs to check: `/healthz`, `/`, `/play`.

`deploy.sh` calls `opfa-deploy deploy lexcraft`, which runs `scripts/komodo-deploy.sh`:

1. `bun install --frozen-lockfile`, `bun run typecheck`, `bun run build` on the laptop.
2. `opfa-deploy komodo check`, then `opfa-deploy image ship lexcraft-web:<tag> --server opfaos --platform linux/arm64` (build on the laptop, `docker load` on OpfaOS). Tag is the CalVer release version.
3. `opfa-deploy komodo deploy lexcraft --local-image` with an in-host health check on `127.0.0.1:3020/healthz`.
4. `scripts/ensure-dns.sh` creates or fixes the Cloudflare record (idempotent).
5. `scripts/install-caddy-site.sh` installs the Caddy site, validates, reloads (restores the previous file if validation fails).
6. `opfa-deploy` polls the public health URL, then tags the release.

## Requirements

- `opfa-deploy` on `PATH` (`pnpm --dir tools/opfa-deploy install-local` in `opfa-aws-manage`) and a Komodo key (`opfa-deploy komodo setup`).
- SSH alias `opfaos` (user `ec2-user`, passwordless `sudo`), Docker with buildx on the laptop.
- `cf` signed in with `dns_records:edit` on `openfarmgroup.com`, and `jq`.
- No secrets exist for this stack. Nothing sensitive is committed or sent to Komodo.

## Notes

- Always redeploy with `./deploy.sh`. The compose file uses `pull_policy: never` and Komodo prunes the `latest` tag after a deploy, so a plain `komodo deploy` or a stack rebuild without a fresh `image ship` can fail to find the image. A running container is unaffected; `restart: unless-stopped` reuses it.
- A laptop resolver may cache NXDOMAIN right after the first DNS record is created, so the public health poll at the end of the first deploy can time out (exit 5) although the site is up. Check with `dig @1.1.1.1`, then tag by hand: `opfa-deploy release --repo . --module lexcraft --scheme calver --new-module -y`.
- The service worker only works over HTTPS; Cloudflare plus Caddy provide it.
- Dictionaries, board sharing, and any backend are Open in `DESIGN.md`. If a backend is added later it is a separate stack, not part of this one.
