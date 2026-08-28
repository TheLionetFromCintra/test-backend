# syntax=docker/dockerfile:1

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY services/api/package.json services/api/
COPY services/swipe/package.json services/swipe/
COPY services/notifications/package.json services/notifications/
RUN npm ci

FROM deps AS build
COPY tsconfig.base.json tsconfig.json ./
COPY packages packages
COPY services services
RUN npx tsc -b

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY services/api/package.json services/api/
COPY services/swipe/package.json services/swipe/
COPY services/notifications/package.json services/notifications/
RUN npm ci --omit=dev && npm cache clean --force
COPY services/api/migrations services/api/migrations
COPY services/swipe/migrations services/swipe/migrations
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/services/api/dist services/api/dist
COPY --from=build /app/services/swipe/dist services/swipe/dist
COPY --from=build /app/services/notifications/dist services/notifications/dist
USER node
CMD ["node", "services/api/dist/server.js"]
