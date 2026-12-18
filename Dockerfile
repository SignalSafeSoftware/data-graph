# syntax=docker/dockerfile:1
# Keep lifecycle checks effective until Trivy includes Alpine 3.25 metadata.
FROM node:26-alpine3.24 AS base

# Install just the runtime libraries and certificates, retaining Alpine's package metadata.
FROM base AS runtime-files
RUN mkdir -p /runtime/tmp /runtime/home/node \
    && apk --no-cache --initdb --root /runtime --keys-dir /etc/apk/keys \
        --repositories-file /etc/apk/repositories add --no-scripts \
        alpine-baselayout-data alpine-release ca-certificates-bundle libatomic libstdc++ \
    && cp /etc/passwd /etc/group /runtime/etc/ \
    && chmod 0700 /runtime/tmp \
    && chown node:node /runtime/home/node /runtime/tmp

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

FROM scratch AS runtime
COPY --from=runtime-files /runtime/ /
COPY --from=base /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production PORT=8080
WORKDIR /app
LABEL org.opencontainers.image.title="Data Graph" \
      org.opencontainers.image.description="Read-only PostgreSQL and MySQL/MariaDB database explorer" \
      org.opencontainers.image.licenses="MIT"
COPY --from=build --chown=node:node /app/package.json /app/LICENSE ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "dist/server/main.js"]
