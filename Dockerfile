FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY public/ ./public/
COPY scripts/static.mjs ./scripts/static.mjs
RUN npm run build:web && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4174 DB_PATH=/data/kubo.sqlite
RUN install -d -m 0700 -o node -g node /data
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.mjs ./
COPY server/ ./server/
COPY --from=deps /app/public ./public/
COPY --from=deps /app/build ./build/
USER node
EXPOSE 4174
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4174/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.mjs", "--built"]
