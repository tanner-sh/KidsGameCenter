FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG GIT_COMMIT
RUN npm run build
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:24-alpine
ARG GIT_COMMIT
LABEL org.opencontainers.image.revision=$GIT_COMMIT
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server.mjs .
COPY backend ./backend
COPY shared ./shared
COPY --from=build /app/node_modules ./node_modules
RUN mkdir data releases && chown node:node data releases
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
