FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY services/runner/package.json services/runner/
RUN CI=true pnpm install --frozen-lockfile --filter @codequest/runner...

FROM deps AS build
COPY tsconfig.base.json ./
COPY services/runner services/runner
RUN pnpm --filter @codequest/runner build

FROM node:20-alpine AS runtime
ENV NODE_ENV=production \
    SECCOMP_PROFILE=/app/infra/seccomp/runner.json \
    DOCKER_CONFIG=/tmp/.docker
WORKDIR /app
# Le runner pilote le démon Docker (socket monté par compose) pour créer un
# conteneur éphémère par exécution ; seule la CLI est embarquée.
RUN apk add --no-cache docker-cli \
  && addgroup -S runner && adduser -S runner -G runner
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/services/runner/node_modules ./services/runner/node_modules
COPY --from=build /app/services/runner/dist ./services/runner/dist
COPY services/runner/package.json ./services/runner/package.json
COPY infra/seccomp/runner.json ./infra/seccomp/runner.json
USER runner
HEALTHCHECK --interval=15s --timeout=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:9464/health || exit 1
CMD ["node", "services/runner/dist/main.js"]
