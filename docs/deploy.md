# Deploying Lexcraft

The demo is a static, client-only PWA (`dist/client`, see `DESIGN.md`) served by nginx (stack `lexcraft`). A second, **temporary** stack `lexcraft-rooms` runs the demo rooms server for the Beer House pilot (`docs/plans/2026-10-27-demo-room-join.md`). A third stack `lexcraft-account` runs the optional account service (Better Auth, profiles, SQLite; `docs/plans/2026-10-28-beer-house-phase1.md`). Local play never needs either; the PWA works without them, and guests are never blocked.

## Shape (chosen)

- **Host:** OpfaOS EC2 (`i-06f2143b75567e68f`, `t4g.large`, linux/arm64, Elastic IP `52.221.30.100`). No new AWS resources.
- **Runtime:** one container, `nginx:1.28.0-alpine`, serving `dist/client` baked into the image `lexcraft-web`. Read-only root filesystem, 64 MiB memory cap. Chosen over a Caddy-in-container or Node server because the build is `COPY` only (no emulated `RUN` steps for linux/arm64) and the footprint is a few MiB.
- **Stack:** Komodo stack `lexcraft` on server `opfaos`, compose `deploy/lexcraft.compose.yaml`, managed with `opfa-deploy komodo deploy` (image loaded locally, never pulled).
- **Port:** container `80` published on `127.0.0.1:3020` only. Nothing is opened in the security group.
- **Rooms stack (temporary):** Komodo stack `lexcraft-rooms` on server `opfaos`, compose `deploy/rooms.compose.yaml`, image `lexcraft-rooms` (`oven/bun:1.4.4-alpine` + the `bun build server/main.ts --target=bun` bundle + `public/dictionaries`, built by `deploy/rooms.Dockerfile`, `COPY` only). Non-root (uid 1000), read-only root filesystem, all capabilities dropped, 128 MiB cap, no secrets in the compose file (optional host env file `/etc/komodo/lexcraft-rooms.env`, see "Account service"); joins `lexcraft-net`. Container `3021` published on `127.0.0.1:3021` only. Env: `ALLOWED_ORIGINS=https://lexcraft.openfarmgroup.com`, `DICTIONARY_DIR=/app/dictionaries`, `ACCOUNT_INTERNAL_URL=http://lexcraft-account:3022`. Health: `GET /api/healthz` -> `ok`. Rooms live in memory.
- **Account stack:** Komodo stack `lexcraft-account` on server `opfaos`, compose `deploy/account.compose.yaml`, image `lexcraft-account` (`oven/bun:1.4.4-alpine` + the `bun build account/main.ts --target=bun` bundle, built by `deploy/account.Dockerfile`, `COPY` only, plus a `--chown` placeholder so the data volume is owned by uid 1000). Non-root (uid 1000), read-only root filesystem (writable: the volume at `/data` and tmpfs `/tmp`), all capabilities dropped, 256 MiB cap. Container `3022` published on `127.0.0.1:3022` only. State: SQLite `account.db` in the named volume `lexcraft-account-data` (`/data`), daily `VACUUM INTO` snapshots in `/data/backups` (14 kept). Env: non-secret values are in the compose file (`BETTER_AUTH_URL`, `ALLOWED_ORIGINS`, `AVATAR_PROVIDER` (`off` for now), `AVATAR_DAILY_CAP`); secrets come from the host file `/etc/komodo/lexcraft-account.env` (see "Account service" below). Health: `GET /api/account/healthz` -> `ok`.
- **Shared network:** Docker network `lexcraft-net` (external to the compose files; `scripts/komodo-deploy.sh` creates it if missing). The account container is `lexcraft-account` on it and the rooms container joins it, so the rooms server reaches `http://lexcraft-account:3022` (`ACCOUNT_INTERNAL_URL`). Nothing else is attached.
- **Edge:** host Caddy terminates TLS. Site file `/etc/caddy/sites/lexcraft.caddy` (source `deploy/caddy/lexcraft.caddy`): `lexcraft.openfarmgroup.com` with `encode gzip` and mutually exclusive `handle` blocks, specific first: `/api/account/internal/*` -> `404` (server-to-server only), `/api/auth/*` and `/api/account/*` -> `reverse_proxy 127.0.0.1:3022` (account), `/api/*` -> `reverse_proxy 127.0.0.1:3021` (rooms HTTP and WebSocket upgrade), everything else -> `reverse_proxy 127.0.0.1:3020` (PWA). Same pattern as `kon.caddy`. The main Caddyfile and other sites are not touched.
- **Port claims:** `3020` (PWA), `3021` (rooms) and `3022` (account) on `127.0.0.1`. `3021` was checked free on OpfaOS on 2026-10-27 (`ss -ltn` over SSH, read-only) and absent from `opfa-aws-manage/resources/ec2.md`. That file lives in another repo; Keios adds the claim there (see "Port claim note" below).
- **DNS:** Cloudflare zone `openfarmgroup.com`, A `lexcraft` -> `52.221.30.100`, proxied (same as `kon`, `os`, `langfuse`). Managed by `scripts/ensure-dns.sh` with the `cf` CLI.
- **Health:** `https://lexcraft.openfarmgroup.com/healthz` (nginx returns `ok`), `https://lexcraft.openfarmgroup.com/api/healthz` (rooms returns `ok`) and `https://lexcraft.openfarmgroup.com/api/account/healthz` (account returns `ok`; `/api/auth/ok` also answers). Inside the host: `http://127.0.0.1:3020/healthz`, `http://127.0.0.1:3021/api/healthz`, `http://127.0.0.1:3022/api/account/healthz`.
- **Caching:** hashed `/assets/*` are immutable; `sw.js`, `manifest.webmanifest`, and the app shell are `no-cache` so the service worker updates. Unknown paths fall back to `/_shell.html`, like the Workbox `navigateFallback`.

## Deploy

Standing rule: after each meaningful change that ships in the PWA (features, fixes) is committed on main, redeploy with `./deploy.sh -y`. Skip only when Keios says so or the change is docs-only or otherwise leaves `dist/client` unchanged. Commit first: the build uses the working tree, but the release tag lands on `HEAD`.

```bash
./deploy.sh --dry-run   # prints the plan for the three stacks, then opfa-deploy plan; deploys nothing, needs no host files
./deploy.sh -y          # canonical path: build, ship, Komodo deploy (three stacks), DNS, Caddy, health
```

`-y` skips the dirty-tree confirmation that `opfa-deploy` otherwise asks for. `deploy.sh` exits 2 on a bad argument, 3 when `opfa-deploy` is missing, and otherwise returns the `opfa-deploy` exit code (non-zero = failed). On success it prints the URLs to check: `/healthz`, `/`, `/play`.

`deploy.sh` calls `opfa-deploy deploy lexcraft`, which runs `scripts/komodo-deploy.sh` (one `opfa-deploy` target, three Komodo stacks, deployed with separate `komodo deploy` calls because `opfa-deploy` takes one stack per call; nothing is reimplemented):

1. `bun install --frozen-lockfile`, `bun run typecheck`, `bun run build` on the laptop.
2. **Network, then account stack**, so the Caddy `/api/auth` and `/api/account` routes never point at nothing: `docker network create lexcraft-net` over SSH if it is missing (always, so rooms can join it even while account is skipped). Then, unless `LEXCRAFT_ACCOUNT=skip`: the script asks the host whether `/etc/komodo/lexcraft-account.env` exists. **Missing => the account stack is skipped with a warning** (auto; `force` exits 4), sign-in stays hidden and the rest deploys as before, so PWA deploys never break. Present => `bun build account/main.ts --target=bun --outfile dist/account/main.js`, `opfa-deploy komodo check`, `opfa-deploy image ship lexcraft-account:a-<12 hex> ...`, `opfa-deploy komodo deploy lexcraft-account --local-image` with an in-host health check on `127.0.0.1:3022/api/account/healthz`. The tag is a hash of the bundle, Dockerfile, compose file, `/data` placeholder and the SHA-256 of the host env file (computed on the host; the content never leaves it), so pasting new credentials and redeploying recreates the container, and an unchanged account is not redeployed (`LEXCRAFT_ACCOUNT=auto`). Redeploying account does not end games.
3. **Rooms stack**, so the Caddy `/api` route never points at nothing: `bun build server/main.ts --target=bun --outfile dist/rooms/main.js`, then `opfa-deploy komodo check`, `opfa-deploy image ship lexcraft-rooms:r-<12 hex> --server opfaos --platform linux/arm64`, and `opfa-deploy komodo deploy lexcraft-rooms --local-image` with an in-host health check on `127.0.0.1:3021/api/healthz`. The tag is a hash of the bundle, word lists, rooms Dockerfile and compose file, not the release version.
4. **Static stack:** `opfa-deploy komodo check`, `opfa-deploy image ship lexcraft-web:<tag> ...` (tag is the CalVer release version), `opfa-deploy komodo deploy lexcraft --local-image` with an in-host health check on `127.0.0.1:3020/healthz`.
5. `scripts/ensure-dns.sh` creates or fixes the Cloudflare record (idempotent).
6. `scripts/install-caddy-site.sh` installs the Caddy site (the `/api` splits), validates, reloads (restores the previous file if validation fails).
7. `opfa-deploy` polls the public health URL (`/healthz`), then tags the release.

### Rooms redeploy rule

Redeploying `lexcraft-rooms` ends every live game (rooms are in memory). **Do not redeploy it while a table is mid-game; do it outside venue hours.** PWA-only redeploys do not touch it: with `LEXCRAFT_ROOMS=auto` (default) `komodo-deploy.sh` redeploys rooms only when the hash tag of its inputs is not already the image of the running `lexcraft-rooms` container, so a change under `src/` that does not alter the bundle, word lists or deploy files leaves it running. A change to `server/`, `src/core/` (the bundle imports it), `public/dictionaries/` or `deploy/rooms.*` does redeploy it. Override with `LEXCRAFT_ROOMS=force` (always redeploy) or `LEXCRAFT_ROOMS=skip` (never; `/api` answers 502 until it is deployed). Check what runs: `ssh opfaos 'sudo docker ps --filter name=lexcraft-rooms --format "{{.Image}} {{.Status}}"'`; logs: `ssh opfaos 'sudo docker logs --tail 50 lexcraft-rooms'`.

The rooms container reads `/etc/komodo/lexcraft-rooms.env` (optional, `required: false`) only when it is created, and the hash tag does not cover that file. After `scripts/account-secrets.sh` writes it for the first time, redeploy rooms **once, outside venue hours**: `LEXCRAFT_ROOMS=force ./deploy.sh -y`. The first deploy of this revision also recreates rooms (the compose file changed: network `lexcraft-net`), which ends live games, so do it outside venue hours too.

### Rooms rollback and removal

- Rollback to the previous rooms build: check out that commit and run `LEXCRAFT_ROOMS=force ./deploy.sh -y`, or ship an older tag with `DEPLOY_ROOMS_TAG`.
- Take the feature offline without touching the PWA: remove the `handle /api/*` block from `deploy/caddy/lexcraft.caddy`, run `bash scripts/install-caddy-site.sh`, and `opfa-deploy komodo remove lexcraft-rooms -y`. Static app and local play keep working.
- Full removal checklist: plan section 12.3 (includes `deploy/rooms.*` and releasing port `3021`).

### Port claim note (for Keios to add to `ec2.md`)

> Lexcraft rooms (temporary demo): Komodo stack `lexcraft-rooms`, container `lexcraft-rooms`, `127.0.0.1:3021` -> 3021, image `lexcraft-rooms:r-<hash>` (`oven/bun:1.4.4-alpine`, linux/arm64), `mem_limit` 128m. Caddy `sites/lexcraft.caddy` now splits `/api/*` -> `127.0.0.1:3021`, rest -> `127.0.0.1:3020`. No security-group change; no secrets. Checked free 2026-10-27 (`ss -ltn` on OpfaOS listed 3000, 3001, 3003, 3011, 3012, 3014, 3020, 3030, 4000, 4001, 8080, 8200 and others on 127.0.0.1; no 3021).

## Account service

Optional. With the stack absent or its env file missing, the PWA and rooms behave exactly as before and sign-in is hidden. Plan: `docs/plans/2026-10-28-beer-house-phase1.md` (3.4, 3.5, A2).

### Secrets (host files, never in git)

| File (OpfaOS, root, mode 600) | Keys |
| --- | --- |
| `/etc/komodo/lexcraft-account.env` | `BETTER_AUTH_SECRET`, `ACCOUNT_TICKET_SECRET`, `ACCOUNT_INTERNAL_TOKEN` (generated); `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY` (Keios) |
| `/etc/komodo/lexcraft-rooms.env` (optional) | `ACCOUNT_TICKET_SECRET`, `ACCOUNT_INTERNAL_TOKEN` (the same values as the account file) |

1. Run `scripts/account-secrets.sh` (over SSH, `--check` to look without writing). It generates the random secrets **on the host** with `openssl`, never overwrites a value that already exists (a second run prints `nothing to change`), refuses to touch a shared key that differs between the two files, prints key names only and never a value, and adds empty placeholders for the three keys Keios provides. Nothing secret is on a command line, in git or in Komodo.
2. Keios pastes `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and (for avatars, later) `GEMINI_API_KEY` into `/etc/komodo/lexcraft-account.env` (`ssh -t opfaos 'sudo -e /etc/komodo/lexcraft-account.env'`). Google client: type *Web application*, authorized redirect URI `https://lexcraft.openfarmgroup.com/api/auth/callback/google`, scopes `openid email profile`, consent screen published *In production* (details in the plan, 3.5). Empty values are fine: `GET /api/account/config` then reports `google:false` and the UI hides sign-in.
3. Deploy: `./deploy.sh -y` (account only recreates when its tag changed; editing the env file changes the tag). First time also `LEXCRAFT_ROOMS=force ./deploy.sh -y` outside venue hours (see "Rooms redeploy rule").

### Backup and restore

- The service snapshots daily (and at startup) to `/data/backups/account-<UTC stamp>.db`, 14 kept, inside volume `lexcraft-account-data`.
- `scripts/account-backup.sh` streams the newest snapshot over SSH to `~/lexcraft-backups/account` (override with `--out DIR` or `LEXCRAFT_BACKUP_DIR`), mode 600, and runs `PRAGMA integrity_check` when `bun` is present; `--list` shows what is on the host. The file holds personal data: keep it out of git and off shared drives. Off-host automation (S3) is a follow-up (plan Q14).
- Restore: `opfa-deploy komodo stop lexcraft-account`, copy the snapshot over `account.db` in the volume and delete `account.db-wal` and `account.db-shm` (for example with a throwaway `docker run --rm -v lexcraft-account-data:/data -v <dir>:/in oven/bun:1.4.4-alpine sh -c 'cp /in/<file> /data/account.db && rm -f /data/account.db-wal /data/account.db-shm && chown 1000:1000 /data/account.db'`), then `opfa-deploy komodo start lexcraft-account`.

### Account rollback and removal

- Redeploy an older build: check out that commit and run `LEXCRAFT_ACCOUNT=force ./deploy.sh -y`, or ship an older tag with `DEPLOY_ACCOUNT_TAG`. The data volume survives container recreation.
- Take sign-in offline without touching the PWA or rooms: `opfa-deploy komodo stop lexcraft-account` (Caddy then answers 502 on `/api/auth` and `/api/account`; clients fall back to guest). `LEXCRAFT_ACCOUNT=skip ./deploy.sh -y` keeps later deploys from starting it again.
- Full removal: `opfa-deploy komodo remove lexcraft-account -y`, remove the three account `handle` blocks from `deploy/caddy/lexcraft.caddy` and reinstall (`bash scripts/install-caddy-site.sh`), delete the volume `lexcraft-account-data` (**destroys all accounts, matches and avatars**; take a backup first), the env files `/etc/komodo/lexcraft-account.env` and `/etc/komodo/lexcraft-rooms.env`, then `docker network rm lexcraft-net` once rooms no longer joins it, and release port `3022` in `ec2.md`.

### Port claim note for `3022` (for Keios to add to `ec2.md`)

`ec2.md` (`opfa-aws-manage/resources/ec2.md`; the host inventory also lives in `infrastructure/ec2/OpfaOS/INFRASTRUCTURE.md`) is in another repo, so Infra adds this:

> Lexcraft account (Beer House Phase 1): Komodo stack `lexcraft-account`, container `lexcraft-account`, `127.0.0.1:3022` -> 3022, image `lexcraft-account:a-<hash>` (`oven/bun:1.4.4-alpine`, linux/arm64), `mem_limit` 256m, named volume `lexcraft-account-data` at `/data` (SQLite + `/data/backups`, 14 daily snapshots). Docker network `lexcraft-net` (shared with `lexcraft-rooms`; rooms reaches `http://lexcraft-account:3022`). Env/secrets: `/etc/komodo/lexcraft-account.env` and `/etc/komodo/lexcraft-rooms.env` (root, mode 600; `scripts/account-secrets.sh` in the lexcraft repo). Caddy `sites/lexcraft.caddy` now routes `/api/auth/*` and `/api/account/*` -> `127.0.0.1:3022`, `/api/account/internal/*` -> 404, `/api/*` -> `127.0.0.1:3021`, rest -> `127.0.0.1:3020`. No security-group change. Port 3022 must be checked free with `ss -ltn` on OpfaOS before the first deploy (not yet checked in this unit).

## Requirements

- `opfa-deploy` on `PATH` (`pnpm --dir tools/opfa-deploy install-local` in `opfa-aws-manage`) and a Komodo key (`opfa-deploy komodo setup`).
- SSH alias `opfaos` (user `ec2-user`, passwordless `sudo`), Docker with buildx on the laptop.
- `cf` signed in with `dns_records:edit` on `openfarmgroup.com`, and `jq`.
- The `lexcraft` and `lexcraft-rooms` stacks need no secrets of their own. The account stack (and the optional rooms ticket keys) read host files under `/etc/komodo` (see "Account service"); nothing sensitive is committed, passed on a command line or sent to Komodo.

## Notes

- Always redeploy with `./deploy.sh`. The compose files use `pull_policy: never` and Komodo prunes the `latest` tag after a deploy, so a plain `komodo deploy` or a stack rebuild without a fresh `image ship` can fail to find the image. A running container is unaffected; `restart: unless-stopped` reuses it.
- The Cloudflare zone setting for WebSockets could not be read with the DNS-scoped `cf` token (403). Cloudflare documents WebSockets as on by default for proxied hostnames, with a 100 s idle timeout on non-Enterprise plans; the rooms server sends a heartbeat every 25 s to stay inside it. The real `wss://` upgrade was checked on 2026-10-27 (plan R6): it works through Cloudflare and Caddy.
- A laptop resolver may cache NXDOMAIN right after the first DNS record is created, so the public health poll at the end of the first deploy can time out (exit 5) although the site is up. Check with `dig @1.1.1.1`, then tag by hand: `opfa-deploy release --repo . --module lexcraft --scheme calver --new-module -y`.
- The service worker only works over HTTPS; Cloudflare plus Caddy provide it.
- Dictionaries and board sharing are Open in `DESIGN.md`. Backends are the temporary rooms server and the account service, each its own stack so a PWA or account redeploy never ends a game.
