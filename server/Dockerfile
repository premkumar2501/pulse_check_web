FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json tsconfig.docker.json ./
COPY src ./src
RUN npx tsc -p tsconfig.docker.json \
    && find dist -type f \( -name '*.map' -o -name '*.d.ts' \) -delete

FROM deps AS dev
ENV NODE_ENV=development
COPY . .
RUN chown -R node:node /app/node_modules
USER node
CMD ["npm", "run", "dev"]

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
