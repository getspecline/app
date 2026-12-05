# syntax=docker/dockerfile:1

FROM node:24-slim AS build
WORKDIR /src
RUN corepack enable
# Every workspace manifest the lockfile lists. A new workspace package needs its line here.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contract/package.json packages/contract/
COPY packages/core/package.json packages/core/
COPY packages/markdown/package.json packages/markdown/
COPY packages/ui/package.json packages/ui/
COPY spikes/stack/package.json spikes/stack/
# Only what the server and web app need; leaves out the spikes (and workerd).
RUN pnpm install --frozen-lockfile --filter "@specline/api..." --filter "@specline/web..."
COPY . .
RUN pnpm --filter @specline/web build && pnpm --filter @specline/api build

FROM node:24-slim
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIR=/app/web \
    MIGRATIONS_DIR=/app/migrations
WORKDIR /app
# pg is the bundle's one external dependency; keep its version equal to apps/api/package.json's. Above the VERSION arg, so this layer is cached and a
# release reuses the pg tree the smoke test ran with.
RUN npm install --no-save --omit=dev pg@8.23.1 && npm cache clean --force
ARG VERSION=dev
ENV SPECLINE_VERSION=$VERSION
COPY --from=build /src/apps/api/dist/ ./
COPY --from=build /src/apps/web/dist/ ./web/
COPY --from=build /src/packages/core/migrations/ ./migrations/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "main.mjs"]
