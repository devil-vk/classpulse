# ClassPulse — build the client and run the Express server in one small image.
# Multi-stage: the first stage builds the Vite bundle, the second runs with prod deps only.
# The run stage also bundles Litestream so the SQLite database can be replicated to object
# storage in production (see litestream.yml + docker-entrypoint.sh). Litestream only activates
# when its env vars are set, so local `docker compose` runs the app directly.

# ---- build stage ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Google sign-in client vars are baked in at build time (Vite). Pass with
#   docker build --build-arg VITE_GOOGLE_CLIENT_ID=... --build-arg VITE_GOOGLE_HD=iith.ac.in .
ARG VITE_GOOGLE_CLIENT_ID=""
ARG VITE_GOOGLE_HD=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
ENV VITE_GOOGLE_HD=$VITE_GOOGLE_HD
RUN npm run build

# ---- run stage ----
FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production

# Litestream (static binary) for continuous SQLite replication to S3-compatible storage.
ARG LITESTREAM_VERSION=0.3.13
RUN apk add --no-cache ca-certificates wget \
 && wget -qO /tmp/litestream.tar.gz "https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-v${LITESTREAM_VERSION}-linux-amd64.tar.gz" \
 && tar -C /usr/local/bin -xzf /tmp/litestream.tar.gz litestream \
 && rm /tmp/litestream.tar.gz

COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
COPY litestream.yml /etc/litestream.yml
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# For local `docker compose`, SQLite persists on a mounted volume. In production Litestream
# replicates it to object storage instead (the volume is simply unused there).
VOLUME ["/app/data"]
EXPOSE 4000

# Container-level health check hitting the app's own /api/health endpoint.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
