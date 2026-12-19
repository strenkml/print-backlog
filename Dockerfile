# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN npm install -g pnpm@12.27.0
WORKDIR /app

# ---- dependencies (cached until the lockfile changes)
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---- build the app and bundle the migrate/seed scripts
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Placeholder values so modules that read env at import time can load during `next build`.
# Real values are supplied when the container runs; none of these end up in the image's runtime env.
ARG BUILD_DATABASE_URL=postgres://build:build@localhost:5432/build
RUN DATABASE_URL=$BUILD_DATABASE_URL \
    BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-runtime \
    NEXT_TELEMETRY_DISABLED=1 \
    pnpm build
RUN pnpm exec esbuild scripts/migrate.ts scripts/seed.ts \
      --bundle --platform=node --format=esm --target=node24 \
      --outdir=dist-tools --out-extension:.js=.mjs \
      --external:next '--external:next/*' \
      "--banner:js=import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);"

# ---- runtime
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    UPLOAD_DIR=/data/uploads
# tzdata: Alpine has no timezone database, so TZ would be ignored without it.
RUN apk add --no-cache tzdata && mkdir -p /data/uploads && chown -R node:node /data /app
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/dist-tools ./tools
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
COPY --chown=node:node docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh
USER node
EXPOSE 3000
VOLUME ["/data/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
ENTRYPOINT ["./entrypoint.sh"]
