FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

# The Prisma CLI is needed at startup for migrate deploy.
COPY package.json package-lock.json ./
COPY dashboard/package.json dashboard/package-lock.json ./dashboard/
RUN npm ci --include=dev && npm --prefix dashboard ci --include=dev && npm cache clean --force

COPY prisma ./prisma
COPY prisma.config.ts ./
# Only the running service has the SQLite volume.
RUN DATABASE_URL=file:/tmp/build.db ./node_modules/.bin/prisma generate
COPY dashboard ./dashboard
RUN npm run build:web

COPY bot ./bot
COPY events ./events
COPY utils ./utils
COPY scripts ./scripts
COPY index.js ./
ENV NODE_ENV=production
CMD ["node", "scripts/start.js"]
