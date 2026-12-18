# syntax=docker/dockerfile:1
FROM node:26-alpine AS base
# The upstream Node image can lag Alpine's BusyBox security updates.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci --ignore-scripts
COPY . .
RUN npm run typecheck && npm run build \
    && npm prune --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund \
    && test ! -d node_modules/typescript \
    && test -z "$(find node_modules -path '*/@typescript/*' -print -quit)"

FROM base AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
LABEL org.opencontainers.image.title="Data Graph" \
      org.opencontainers.image.description="Read-only PostgreSQL and MySQL/MariaDB database explorer" \
      org.opencontainers.image.licenses="MIT"
COPY --from=build --chown=node:node /app/package.json /app/LICENSE ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
# Startup and health checks use Node directly; package managers are build-only.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "dist/server/main.js"]
