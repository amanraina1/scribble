FROM oven/bun:1-alpine AS builder

WORKDIR /app

COPY package.json bun.lock ./
COPY apps/http-server/package.json ./apps/http-server/
COPY packages/db/package.json ./packages/db/
COPY packages/common/package.json ./packages/common/
COPY packages/typescript-config/ ./packages/typescript-config/
COPY packages/eslint-config/ ./packages/eslint-config/

RUN bun install --frozen-lockfile

COPY apps/http-server ./apps/http-server
COPY packages/db ./packages/db
COPY packages/common ./packages/common

RUN bun run --filter @repo/common build && \
  bun run --filter @repo/db build && \
  bun run --filter http-server build

FROM oven/bun:1-alpine

WORKDIR /app

COPY package.json bun.lock ./
COPY apps/http-server/package.json ./apps/http-server/
COPY packages/db/package.json ./packages/db/
COPY packages/common/package.json ./packages/common/
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/eslint-config/package.json ./packages/eslint-config/

RUN bun install --frozen-lockfile --production

COPY --from=builder /app/apps/http-server/dist ./apps/http-server/dist
COPY --from=builder /app/packages/db ./packages/db
COPY --from=builder /app/packages/common ./packages/common

ENV NODE_ENV=production
EXPOSE 3001

CMD ["bun", "apps/http-server/dist/index.js"]