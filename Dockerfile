FROM node:22-bookworm-slim AS build
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --no-audit
COPY . .
RUN npm run build && npm prune --omit=dev --workspaces --include-workspace-root

FROM node:22-bookworm-slim AS api
WORKDIR /srv
ENV NODE_ENV=production
COPY --from=build /srv/node_modules ./node_modules
COPY --from=build /srv/packages/contracts ./packages/contracts
COPY --from=build /srv/apps/api ./apps/api
USER node
CMD ["node","apps/api/dist/main.js"]

FROM node:22-bookworm-slim AS web
WORKDIR /srv/apps/web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /srv/node_modules /srv/node_modules
COPY --from=build /srv/packages/contracts /srv/packages/contracts
COPY --from=build --chown=node:node /srv/apps/web ./
USER node
CMD ["node","../../node_modules/next/dist/bin/next","start","-H","0.0.0.0"]
