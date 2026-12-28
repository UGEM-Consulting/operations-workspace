# syntax=docker/dockerfile:1
# Section 97: the nightly copy of the database, a scheduled job of its own on Render (docs/backups/setup.md). Never the API.
# Build from the repository's root: docker build -f apps/api/backup.Dockerfile .
FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# The root's own install script only repairs Argon2 on a Mac, and this job signs nobody in.
RUN npm ci --ignore-scripts --include=dev --workspace=@operations/api
COPY apps/api apps/api
RUN npm run build --workspace=@operations/api && npm prune --omit=dev --workspace=@operations/api

FROM node:24-trixie-slim
# pg_dump refuses a database newer than itself: raise this with, or before, every upgrade of the database.
ARG PG_MAJOR=18
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates postgresql-common \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && apt-get install -y --no-install-recommends "postgresql-client-${PG_MAJOR}" \
  && rm -rf /var/lib/apt/lists/*
# age from its own release: Debian's is too old for the keys age makes since 1.4.0. The checksum is on the release's page.
ADD --checksum=sha256:63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz /tmp/age.tar.gz
RUN tar -xzf /tmp/age.tar.gz -C /usr/local/bin --strip-components=1 age/age age/age-keygen && rm /tmp/age.tar.gz
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/
USER node
CMD ["node", "apps/api/dist/backup/database-copy.js"]
