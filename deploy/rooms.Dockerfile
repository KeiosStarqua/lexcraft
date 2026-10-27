# Temporary demo rooms server (stack `lexcraft-rooms`; plan docs/plans/2026-10-27-demo-room-join.md, R4).
# No RUN steps: the build is plain COPY, so linux/arm64 builds on the laptop without emulation.
# Build context is the repo root and must hold the server bundle, produced beforehand by
#   bun build server/main.ts --target=bun --outfile dist/rooms/main.js
# (scripts/komodo-deploy.sh does this). deploy/rooms.Dockerfile.dockerignore keeps only the bundle
# and the word lists. The entrypoint server/main.ts comes from unit R2; the env names below
# (PORT, HOST, DICTIONARY_DIR, ALLOWED_ORIGINS) are the plan's section 7 contract.
FROM oven/bun:1.4.4-alpine

WORKDIR /app
COPY dist/rooms/main.js /app/main.js
COPY public/dictionaries /app/dictionaries

ENV PORT=3021 \
    HOST=0.0.0.0 \
    DICTIONARY_DIR=/app/dictionaries

# `bun` (uid 1000) ships with the base image.
USER bun
EXPOSE 3021
CMD ["bun", "/app/main.js"]
