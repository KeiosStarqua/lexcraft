# deploy

## Purpose

Deploy artifacts for the Lexcraft demo on OpfaOS: a static nginx image, the Komodo compose file, and the host Caddy site. The runbook and rationale are in `docs/deploy.md`.

## Ownership

- `Dockerfile`, `nginx.conf` — static server image for `dist/client` (linux/arm64, `COPY` only)
- `lexcraft.compose.yaml` — Komodo stack `lexcraft` on server `opfaos`
- `caddy/lexcraft.caddy` — source of `/etc/caddy/sites/lexcraft.caddy` on OpfaOS
- Canonical deploy path is `./deploy.sh -y`, run after each meaningful shipped change is committed on main (rule and exceptions in root `AGENTS.md` and `docs/deploy.md`)
- Callers live outside this folder: root `deploy.sh` and `scripts/komodo-deploy.sh`, `scripts/ensure-dns.sh`, `scripts/install-caddy-site.sh`

## Local Contracts

- The app port binds to `127.0.0.1:3020` only. Never publish it publicly or open it in the security group; Caddy terminates TLS.
- The image is built on the operator machine, loaded with `opfa-deploy image ship`, and never pulled (`pull_policy: never`). Do not reimplement `opfa-deploy`.
- No secrets in this folder or in the Komodo stack.
- Port `3020` and the stack name `lexcraft` are claimed on OpfaOS; check `opfa-aws-manage/resources/ec2.md` before changing them.
- Keep SPA fallback to `/_shell.html` and `no-cache` on `sw.js`, the manifest, and the shell in `nginx.conf`.
- The Caddy installer touches only `sites/lexcraft.caddy`, never the main Caddyfile or other sites.

## Work Guidance

- Pin image tags. Match the `kon` deploy pattern in `opfa-aws-manage/tools/opfa-deploy/AGENTS.md`.

## Verification

- `./deploy.sh --dry-run` prints the plan.
- `./deploy.sh -y` exits 0 and prints the check URLs.
- After a deploy: `https://lexcraft.openfarmgroup.com/healthz` returns `ok` and `/` returns the app.

## Child DOX Index

No child docs.
