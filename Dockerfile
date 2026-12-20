FROM node:24-alpine3.23 AS build
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node package.json package-lock.json .npmrc ./
COPY --chown=node:node apps ./apps
COPY --chown=node:node packages ./packages
COPY --chown=node:node services/api ./services/api
COPY --chown=node:node tsconfig.base.json eslint.config.mjs ./
USER node
RUN npm ci
ENV NEXT_TELEMETRY_DISABLED=1 SKILLSETU_STANDALONE=1
ARG SKILLSETU_PUBLIC_ORIGIN=http://localhost:3000
# The pages are prerendered, so the API address the browser calls is fixed at build time.
# On the public server the API is served under the same address (/api), so both equal the site.
ARG SKILLSETU_API_ORIGIN=http://127.0.0.1:4100
ARG VITE_API_ORIGIN=http://127.0.0.1:4100
ARG SUPPORT_EMAIL=
ARG SUPPORT_PHONE=
RUN SKILLSETU_PUBLIC_ORIGIN="$SKILLSETU_PUBLIC_ORIGIN" SKILLSETU_API_ORIGIN="$SKILLSETU_API_ORIGIN" VITE_API_ORIGIN="$VITE_API_ORIGIN" \
    SUPPORT_EMAIL="$SUPPORT_EMAIL" SUPPORT_PHONE="$SUPPORT_PHONE" npm run build

FROM build AS api-dependencies
RUN npm ci --omit=dev --ignore-scripts --workspace @skillsetu/api --no-audit --no-fund

FROM alpine:3.23 AS node-runtime
RUN apk upgrade --no-cache && apk add --no-cache nodejs
WORKDIR /app
ENV NODE_ENV=production
USER 1000:1000

FROM node-runtime AS web
ENV HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/public ./apps/web/public
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
USER root
RUN mkdir -p apps/web/.next/cache && chown 1000:1000 apps/web/.next/cache
USER 1000:1000
EXPOSE 3000
CMD ["node","apps/web/server.js"]

FROM alpine:3.24 AS admin
RUN apk upgrade --no-cache && apk add --no-cache nginx
COPY infra/admin/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/apps/admin/dist /usr/share/nginx/html
USER nginx
EXPOSE 5174
CMD ["nginx","-g","daemon off;"]

FROM node-runtime AS api
ENV HOST=0.0.0.0
COPY --from=api-dependencies /app/node_modules ./node_modules
COPY --from=build /app/packages/contracts ./packages/contracts
COPY --from=build /app/services/api/dist ./services/api/dist
COPY infra/migrations ./infra/migrations
EXPOSE 4100
CMD ["node","services/api/dist/server.mjs"]
