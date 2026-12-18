#!/bin/sh
# Container entrypoint. If Litestream object-storage credentials are present, restore the SQLite
# database from the replica (if one exists) and then run the app under continuous replication.
# If they are NOT present (e.g. local `docker compose`), just run the app directly — so this image
# behaves exactly like the plain server everywhere except on the production host.
set -e

DB=/app/data/classpulse.db
mkdir -p /app/data

if [ -n "$LITESTREAM_ACCESS_KEY_ID" ] && [ -n "$LITESTREAM_BUCKET" ]; then
  echo "[entrypoint] Litestream configured — restoring $DB from replica if it exists…"
  litestream restore -if-replica-exists -config /etc/litestream.yml "$DB" || true
  echo "[entrypoint] Starting app under Litestream replication…"
  exec litestream replicate -config /etc/litestream.yml -exec "node server/index.js"
else
  echo "[entrypoint] Litestream not configured — starting app directly."
  exec node server/index.js
fi
