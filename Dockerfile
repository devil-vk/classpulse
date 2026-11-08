# ClassPulse — build the client and run the Express server in one small image.
# Multi-stage: the first stage builds the Vite bundle, the second runs with prod deps only.

# ---- build stage ----
FROM node:22-alpine AS build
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
FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=build /app/client/dist ./client/dist

# SQLite data lives on a mounted volume so it survives container restarts/upgrades.
VOLUME ["/app/data"]
EXPOSE 4000

# Container-level health check hitting the app's own /api/health endpoint.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
