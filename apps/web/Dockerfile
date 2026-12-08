# Build from the repository root:  docker build -f apps/web/Dockerfile -t medimirror-web .
FROM node:22-slim AS build
WORKDIR /repo
COPY packages/core ./packages/core
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/
RUN cd apps/web && npm ci
COPY apps/web ./apps/web
COPY ml/artifacts ./ml/artifacts
ARG NEXT_PUBLIC_SITE_URL=https://medimirror.example.in
# Rewrites (/api -> API) are fixed at build time, so the API address is a build argument too.
ARG API_URL=http://api:8000
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL API_URL=$API_URL NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
RUN cd apps/web && npm run build

FROM node:22-slim
WORKDIR /srv
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
