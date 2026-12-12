# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    NISA_LISTEN_HOST=0.0.0.0 \
    NISA_API_PORT=8081 \
    NISA_DB_PATH=/app/data/nisa.db

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/src/data/image-variants.json ./src/data/image-variants.json
COPY --from=builder /app/public/uploads ./public/uploads

RUN rm -f /app/server/data/*.db* && mkdir -p /app/data /app/public/uploads

EXPOSE 8081

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${NISA_API_PORT}/api/health" >/dev/null || exit 1

CMD ["node", "server/index.mjs"]
