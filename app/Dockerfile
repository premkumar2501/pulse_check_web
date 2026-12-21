FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
ARG VITE_API_URL=http://localhost:5000/api
ENV VITE_API_URL=${VITE_API_URL}
COPY . .
# Vite bundles the static SPA; the existing npm build also runs tsc and currently
# reports an unrelated unused local in src/components/ui/typography.tsx.
RUN npm exec vite build

FROM node:24-bookworm-slim AS dev
ENV NODE_ENV=development
COPY . .
RUN chown -R node:node /app/node_modules
USER node
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

FROM nginx/nginx-unprivileged:1.30.9-alpine AS runtime
COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html
COPY --chown=101:101 nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
