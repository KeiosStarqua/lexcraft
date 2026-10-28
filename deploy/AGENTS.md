# deploy

## Purpose

Deploy artifacts for the Lexcraft demo on OpfaOS: a static nginx image and its Komodo compose file, the temporary demo rooms server image and its compose file, the account service image and its compose file, and the host Caddy site. The runbook and rationale are in `docs/deploy.md`.

## Ownership

- `Dockerfile`, `nginx.conf` — static server image for `dist/client` (linux/arm64, `COPY` only)
- `lexcraft.compose.yaml` — Komodo stack `lexcraft` on server `opfaos`
- `rooms.Dockerfile`, `rooms.Dockerfile.dockerignore`, `rooms.compose.yaml` — Komodo stack `lexcraft-rooms`: temporary demo rooms server (Bun, linux/arm64, `COPY` only; plan `docs/plans/2026-10-27-demo-room-join.md`). Removable with the rooms feature (plan section 12.3)
- `account.Dockerfile`, `account.Dockerfile.dockerignore`, `account-data/.keep`, `account.compose.yaml` — Komodo stack `lexcraft-account`: the account service (Bun + Better Auth + SQLite, linux/arm64, `COPY` only; plan `docs/plans/2026-10-28-beer-house-phase1.md`, unit A2). `account-data/.keep` is the `--chown` placeholder that gives the named volume `lexcraft-account-data` (`/data`) its non-root owner
- `caddy/lexcraft.caddy` — source of `/etc/caddy/sites/lexcraft.caddy` on OpfaOS, specific `handle` blocks first: `/api/account/internal/*` -> `404`, `/api/auth/*` and `/api/account/*` -> `127.0.0.1:3022` (account), `/api/*` -> `127.0.0.1:3021` (rooms), everything else -> `127.0.0.1:3020` (PWA)
- Canonical deploy path is `./deploy.sh -y`, run after each meaningful shipped change is committed on main (rule and exceptions in root `AGENTS.md` and `docs/deploy.md`)
- Callers live outside this folder: root `deploy.sh` and `scripts/komodo-deploy.sh`, `scripts/ensure-dns.sh`, `scripts/install-caddy-site.sh`, `scripts/account-secrets.sh` (creates the host env files) and `scripts/account-backup.sh` (pulls a snapshot)

## Local Contracts

- The app ports bind to `127.0.0.1` only: `3020` (PWA), `3021` (rooms) and `3022` (account). Never publish them publicly or open them in the security group; Caddy terminates TLS.
- Images are built on the operator machine, loaded with `opfa-deploy image ship`, and never pulled (`pull_policy: never`). Do not reimplement `opfa-deploy`.
- No secrets in this folder or in the Komodo stacks. Secrets live only in the host files `/etc/komodo/lexcraft-account.env` and `/etc/komodo/lexcraft-rooms.env` (root, mode 600), read by compose `env_file` with `required: false` so `docker compose config` works without them; `scripts/account-secrets.sh` writes them (idempotent, prints key names only).
- Account image: no `RUN` steps, non-root (uid 1000), read-only root with `/data` (volume) and `/tmp` (tmpfs) writable, `cap_drop: ALL`, 256 MiB. Context is only `dist/account/main.js` and the placeholder (`account.Dockerfile.dockerignore`). Env contract with `account/`: `PORT`, `HOST`, `DATA_DIR`, `BETTER_AUTH_URL`, `ALLOWED_ORIGINS`, `AVATAR_PROVIDER`, `AVATAR_DAILY_CAP` in the compose file; secrets from the env file. Never set `LEXCRAFT_DEV` here.
- Shared Docker network `lexcraft-net` is `external` in both compose files and created by `scripts/komodo-deploy.sh` (idempotent). Only `lexcraft-account` and `lexcraft-rooms` join it; rooms reaches the account service as `http://lexcraft-account:3022`.
- Caddy answers `404` for `/api/account/internal/*`; the account service additionally demands the bearer token there. Keep that block before the account and rooms blocks.
- `scripts/komodo-deploy.sh` order: network -> account -> rooms -> web. `LEXCRAFT_ACCOUNT=auto|force|skip`: auto and force redeploy account only when its tag (bundle, Dockerfile, compose, placeholder, SHA-256 of the host env file computed on the host) is not already running; the stack is skipped with a warning while the host env file is missing (`force` exits 4), so PWA deploys never break. Redeploying account does not end games.
- Ports `3020`, `3021`, `3022` and the stack names `lexcraft`, `lexcraft-rooms`, `lexcraft-account` are claimed on OpfaOS; check `opfa-aws-manage/resources/ec2.md` before changing them. `3021` and `3022` are not yet recorded in `ec2.md` (another repo): Keios adds them from the notes in `docs/deploy.md` (3022 was not yet checked free on the host).
- Rooms image: no `RUN` steps, non-root, read-only root, no secrets; context is only `dist/rooms/main.js` and `public/dictionaries` (`rooms.Dockerfile.dockerignore`). Env contract with `server/`: `PORT`, `HOST`, `ALLOWED_ORIGINS`, `DICTIONARY_DIR`.
- Redeploying `lexcraft-rooms` ends all live games. `scripts/komodo-deploy.sh` deploys it first and only when its input hash changed (`LEXCRAFT_ROOMS=auto|force|skip`); never force it during venue hours.
- Keep SPA fallback to `/_shell.html` and `no-cache` on `sw.js`, the manifest, and the shell in `nginx.conf`.
- The Caddy installer touches only `sites/lexcraft.caddy`, never the main Caddyfile or other sites.

## Work Guidance

- Pin image tags (`nginx:1.28.0-alpine`, `oven/bun:1.4.4-alpine`; the rooms and account Dockerfiles both use the latter). Match the `kon` deploy pattern in `opfa-aws-manage/tools/opfa-deploy/AGENTS.md`.

## Verification

- `./deploy.sh --dry-run` prints the plan for the three stacks and needs no host files.
- `docker compose -f deploy/rooms.compose.yaml config -q`, `docker compose -f deploy/account.compose.yaml config -q` and `opfa-deploy komodo check --compose-file ...` for each pass; the Caddy file passes `caddy validate` and `caddy fmt` (no local binary: `docker run --rm -v "$PWD/deploy/caddy:/c:ro" caddy:2-alpine caddy fmt --diff /c/lexcraft.caddy`).
- `bun test scripts` runs the `account-secrets.sh` test (idempotence, no secret output).
- `./deploy.sh -y` exits 0 and prints the check URLs.
- After a deploy: `https://lexcraft.openfarmgroup.com/healthz` returns `ok`, `/api/healthz` returns `ok` (rooms), `/api/account/healthz` returns `ok` (account), `/api/account/internal/matches` returns `404`, and `/` returns the app.

## Child DOX Index

No child docs.
