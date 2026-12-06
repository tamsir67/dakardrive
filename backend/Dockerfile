# API DakarDrive : image de production multi-étapes (Node 22 LTS, utilisateur non root)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=4000 TZ=Africa/Dakar
WORKDIR /app
RUN mkdir -p /app/uploads && chown node:node /app/uploads
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json openapi.yaml ./
COPY migrations ./migrations
COPY seeds ./seeds
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health || exit 1
# Node gère SIGTERM (arrêt propre dans server.ts) ; docker compose ajoute « init: true » pour les processus zombies.
CMD ["node", "dist/server.js"]
