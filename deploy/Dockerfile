# Static server for the Lexcraft PWA (dist/client from `bun run build`).
# No RUN steps: the build is plain COPY, so linux/arm64 builds on the laptop without emulation.
# Build context is the repo root; .dockerignore keeps only dist/client and deploy/nginx.conf.
FROM nginx:1.28.0-alpine

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY dist/client /usr/share/nginx/html

EXPOSE 80
