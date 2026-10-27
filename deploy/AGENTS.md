# deploy

## Purpose

Deploy artifacts for the Lexcraft demo on OpfaOS: a static nginx image and its Komodo compose file, the temporary demo rooms server image and its compose file, and the host Caddy site. The runbook and rationale are in `docs/deploy.md`.

## Ownership

- `Dockerfile`, `nginx.conf` — static server image for `dist/client` (linux/arm64, `COPY` only)
- `lexcraft.compose.yaml` — Komodo stack `lexcraft` on server `opfaos`
- `rooms.Dockerfile`, `rooms.Dockerfile.dockerignore`, `rooms.compose.yaml` — Komodo stack `lexcraft-rooms`: temporary demo rooms server (Bun, linux/arm64, `COPY` only; plan `docs/plans/2026-10-27-demo-room-join.md`). Removable with the rooms feature (plan section 12.3)
- `caddy/lexcraft.caddy` — source of `/etc/caddy/sites/lexcraft.caddy` on OpfaOS: `/api/*` -> `127.0.0.1:3021` (rooms), everything else -> `127.0.0.1:3020` (PWA)
- Canonical deploy path is `./deploy.sh -y`, run after each meaningful shipped change is committed on main (rule and exceptions in root `AGENTS.md` and `docs/deploy.md`)
- Callers live outside this folder: root `deploy.sh` and `scripts/komodo-deploy.sh`, `scripts/ensure-dns.sh`, `scripts/install-caddy-site.sh`

## Local Contracts

- The app ports bind to `127.0.0.1` only: `3020` (PWA) and `3021` (rooms). Never publish them publicly or open them in the security group; Caddy terminates TLS.
- Images are built on the operator machine, loaded with `opfa-deploy image ship`, and never pulled (`pull_policy: never`). Do not reimplement `opfa-deploy`.
- No secrets in this folder or in the Komodo stacks.
- Ports `3020`, `3021` and the stack names `lexcraft`, `lexcraft-rooms` are claimed on OpfaOS; check `opfa-aws-manage/resources/ec2.md` before changing them. `3021` is not yet recorded in `ec2.md` (another repo): Keios adds it from the note in `docs/deploy.md`.
- Rooms image: no `RUN` steps, non-root, read-only root, no secrets; context is only `dist/rooms/main.js` and `public/dictionaries` (`rooms.Dockerfile.dockerignore`). Env contract with `server/`: `PORT`, `HOST`, `ALLOWED_ORIGINS`, `DICTIONARY_DIR`.
- Redeploying `lexcraft-rooms` ends all live games. `scripts/komodo-deploy.sh` deploys it first and only when its input hash changed (`LEXCRAFT_ROOMS=auto|force|skip`); never force it during venue hours.
- Keep SPA fallback to `/_shell.html` and `no-cache` on `sw.js`, the manifest, and the shell in `nginx.conf`.
- The Caddy installer touches only `sites/lexcraft.caddy`, never the main Caddyfile or other sites.

## Work Guidance

- Pin image tags (`nginx:1.28.0-alpine`, `oven/bun:1.4.4-alpine`). Match the `kon` deploy pattern in `opfa-aws-manage/tools/opfa-deploy/AGENTS.md`.

## Verification

- `./deploy.sh --dry-run` prints the plan for both stacks.
- `docker compose -f deploy/rooms.compose.yaml config -q` and `opfa-deploy komodo check --compose-file deploy/rooms.compose.yaml` pass; the Caddy file passes `caddy validate` and `caddy fmt`.
- `./deploy.sh -y` exits 0 and prints the check URLs.
- After a deploy: `https://lexcraft.openfarmgroup.com/healthz` returns `ok`, `/api/healthz` returns `ok` (rooms), and `/` returns the app.

## Child DOX Index

No child docs.
