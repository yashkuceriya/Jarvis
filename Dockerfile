# Multi-stage build for Jarvis server
FROM node:20-alpine AS base
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json package-lock.json* ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --ignore-scripts

# Build shared + server
FROM deps AS server-build
COPY shared/ shared/
COPY server/ server/
COPY tsconfig.json ./
RUN cd shared && npx tsc && cd ../server && npx tsc

# Build client
FROM deps AS client-build
COPY shared/ shared/
COPY client/ client/
COPY tsconfig.json ./
RUN cd client && npx vite build

# Production server
FROM node:20-alpine AS server
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules node_modules/
COPY --from=server-build /app/server/dist server/dist/
COPY --from=server-build /app/shared/dist shared/dist/
COPY --from=client-build /app/client/dist client/dist/
COPY server/package.json server/
COPY shared/package.json shared/
COPY package.json ./

EXPOSE 3131
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q --spider http://localhost:3131/live || exit 1

CMD ["node", "server/dist/index.js"]
