# One image for every process: the web app (next start) and the workers (tsx), selected by command.
# Built on the deployment host (infrastructure/single-server/deploy.sh); see docs/operations/deployment.md.
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.9.1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @acknowleg/db generate
# Builds must not need runtime configuration (auth is created on first use); these are placeholders.
RUN APP_URL=https://build.invalid BETTER_AUTH_SECRET=build-only-placeholder-build-only-placeholder \
    pnpm --filter @acknowleg/web build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.9.1 && mkdir -p /data/storage && chown node:node /data/storage
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3100
CMD ["pnpm", "--filter", "@acknowleg/web", "start"]
