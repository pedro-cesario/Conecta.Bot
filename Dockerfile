# Build Stage — Compila o frontend web e o entrypoint do backend fino
FROM node:24-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN npm run build && npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=backend/server.js

# Runtime Stage — Node.js 24 Alpine na porta 8098
FROM node:24-alpine

RUN apk add --no-cache tzdata wget
ENV TZ=America/Sao_Paulo
ENV NODE_ENV=production
ENV PORT=8098
ENV BOT_PORT=8098
ENV CONTEXT_ROOT=/app/context_conecta
ENV SQLITE_PATH=/app/data/conecta-bot.db

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/backend ./backend
COPY --from=builder /app/core ./core
COPY --from=builder /app/context_conecta ./context_conecta
COPY --from=builder /app/runtime ./runtime
RUN mkdir -p /app/data

EXPOSE 8098

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
  CMD wget --spider -q http://localhost:8098/health || exit 1

CMD ["node", "runtime/supervisor.mjs"]
