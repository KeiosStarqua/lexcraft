# Account service (stack `lexcraft-account`; plan docs/plans/2026-10-28-beer-house-phase1.md, A2).
# No RUN steps: the build is plain COPY, so linux/arm64 builds on the laptop without emulation.
# Build context is the repo root and must hold the service bundle, produced beforehand by
#   bun build account/main.ts --target=bun --outfile dist/account/main.js
# (scripts/komodo-deploy.sh does this). deploy/account.Dockerfile.dockerignore keeps only the bundle
# and the /data placeholder. Better Auth and the SQL migrations are inside the bundle: no node_modules.
FROM oven/bun:1.4.4-alpine

WORKDIR /app
COPY dist/account/main.js /app/main.js
# Gives the named volume `lexcraft-account-data` the non-root owner on its first creation, so the
# deploy needs no host-side mkdir/chown. `bun` is uid/gid 1000 in the base image.
COPY --chown=1000:1000 deploy/account-data/.keep /data/.keep

ENV PORT=3022 \
    HOST=0.0.0.0 \
    DATA_DIR=/data

USER bun
EXPOSE 3022
CMD ["bun", "/app/main.js"]
