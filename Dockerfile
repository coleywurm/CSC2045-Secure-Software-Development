# Official Node multi-platform index pinned so the base cannot silently change.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app
RUN chown node:node /app
USER node

FROM base AS test
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-fund
COPY --chown=node:node eslint.config.js ./
COPY --chown=node:node src/ ./src/
COPY --chown=node:node tests/ ./tests/
COPY --chown=node:node scripts/create-demo-credentials.js ./scripts/create-demo-credentials.js
ENV NODE_ENV=test
ENV NPM_CONFIG_CACHE=/tmp/npm-cache
CMD ["npm", "run", "check"]

FROM base AS app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund
COPY --chown=node:node src/ ./src/
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node", "--input-type=module", "-e", "const r = await fetch('http://127.0.0.1:3000/health/live'); if (!r.ok) process.exit(1);"]
CMD ["node", "src/server.js"]
