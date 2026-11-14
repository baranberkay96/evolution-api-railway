#!/bin/bash
# Railway entrypoint for Evolution API. Replaces upstream's
# `. ./Docker/scripts/deploy_database.sh && npm run start:prod`, which prints the full
# database URL (with password) to the log and stops on a database that is still starting.
#
# Values from the deploy form never stop the deploy: an invalid value is logged and
# replaced by the default. An unusable API key locks the API with a random key instead
# of leaving it open (see AUTHENTICATION_API_KEY below).
set -uo pipefail
cd /evolution || exit 1

log() { echo "[railway] $*"; }
warn() { echo "[railway] WARNING: $*"; }

log "This service runs Evolution API ${EVOLUTION_VERSION} (https://github.com/evolution-foundation/evolution-api)."
log "License: Apache-2.0 with additional conditions (keep the Manager's logo and copyright; show your admins that Evolution API is used). Community Railway template, not affiliated with Evolution Foundation, Meta or WhatsApp."

valid_int() { [[ "$1" =~ ^[0-9]{1,6}$ ]] && (( 10#$1 >= $2 && 10#$1 <= $3 )); }

# --- HTTP port -------------------------------------------------------------------
port="${PORT:-8080}"
if ! valid_int "$port" 1 65535; then
  warn "PORT='${port}' is not a port number; using 8080"
  port=8080
fi
port=$((10#$port))
export PORT="$port" SERVER_PORT="$port"
if [[ -n "${SERVER_TYPE:-}" && "${SERVER_TYPE}" != "http" ]]; then
  warn "SERVER_TYPE='${SERVER_TYPE}' ignored: Railway terminates HTTPS at its edge, the service speaks HTTP"
fi
export SERVER_TYPE=http

# --- Public URL (used in webhooks, media links and the Manager) --------------------
url="${SERVER_URL:-}"
url="${url%/}"
if ! [[ "$url" =~ ^https?://[^/[:space:]]+(/[^[:space:]]*)?$ ]]; then
  if [[ -n "${RAILWAY_PUBLIC_DOMAIN:-}" ]]; then fallback="https://${RAILWAY_PUBLIC_DOMAIN}"; else fallback="http://localhost:${port}"; fi
  if [[ -n "$url" ]]; then warn "SERVER_URL='${url}' is not an http(s) URL; using ${fallback}"; else log "SERVER_URL is empty; using ${fallback}"; fi
  url="$fallback"
fi
export SERVER_URL="$url"

# --- Global API key ----------------------------------------------------------------
key="${AUTHENTICATION_API_KEY:-}"
reason=""
if [[ -z "$key" ]]; then
  reason="is empty"
elif (( ${#key} < 16 )); then
  reason="is shorter than 16 characters"
elif (( ${#key} > 512 )); then
  reason="is longer than 512 characters"
elif ! LC_ALL=C bash -c '[[ "$1" =~ ^[[:graph:]]+$ ]]' _ "$key"; then
  reason="contains spaces or characters that are not printable ASCII"
else
  case "$key" in
    429683C4C977415CAAFCCE10F7D57E11 | BQYHJGJHJ | change-me | changeme)
      reason="is a public example value" ;;
  esac
fi
if [[ -n "$reason" ]]; then
  key="$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  warn "AUTHENTICATION_API_KEY ${reason}. The API and the Manager are LOCKED with a random key that nobody knows."
  warn "Fix: set AUTHENTICATION_API_KEY on this service to 16-512 printable characters without spaces, then redeploy."
fi
export AUTHENTICATION_API_KEY="$key"
unset key

# --- Postgres ------------------------------------------------------------------------
if [[ -n "${DATABASE_PROVIDER:-}" && "${DATABASE_PROVIDER}" != "postgresql" ]]; then
  warn "DATABASE_PROVIDER='${DATABASE_PROVIDER}' is not supported by this template; using postgresql"
fi
export DATABASE_PROVIDER=postgresql
if [[ "${DATABASE_SAVE_DATA_INSTANCE:-true}" != "true" ]]; then
  warn "DATABASE_SAVE_DATA_INSTANCE=true is required here (instances and WhatsApp credentials live in Postgres); ignoring '${DATABASE_SAVE_DATA_INSTANCE}'"
fi
export DATABASE_SAVE_DATA_INSTANCE=true

wait_secs="${RAILWAY_WAIT_SECONDS:-600}"
if ! valid_int "$wait_secs" 10 3600; then
  warn "RAILWAY_WAIT_SECONDS='${wait_secs}' is not 10-3600; using 600"
  wait_secs=600
fi

db="${DATABASE_CONNECTION_URI:-${DATABASE_URL:-}}"
if [[ -z "$db" ]]; then
  echo "[railway] ERROR: DATABASE_CONNECTION_URI is empty. Set it to \${{Postgres.DATABASE_URL}} on this service. Retrying in 30 s." >&2
  sleep 30
  exit 1
fi
export DATABASE_CONNECTION_URI="$db"
unset db

node /railway/wait-for.cjs Postgres "$DATABASE_CONNECTION_URI" 5432 "$wait_secs"
case $? in
  0) ;;
  2) echo "[railway] ERROR: fix DATABASE_CONNECTION_URI (expected postgresql://user:password@host:5432/db). Retrying in 30 s." >&2
     sleep 30
     exit 1 ;;
  *) warn "continuing; the migration below retries" ;;
esac

# Upstream's db:deploy without npm or dotenv, and without printing the URL.
rm -rf prisma/migrations && cp -r prisma/postgresql-migrations prisma/migrations
migrated=""
for attempt in 1 2 3 4 5 6; do
  if node node_modules/prisma/build/index.js migrate deploy --schema prisma/postgresql-schema.prisma; then
    migrated=1
    break
  fi
  warn "database migration failed (attempt ${attempt}/6); retrying in $((attempt * 10)) s"
  sleep $((attempt * 10))
done
if [[ -z "$migrated" ]]; then
  echo "[railway] ERROR: database migrations failed; check the Postgres service. Restarting." >&2
  exit 1
fi

# --- Redis ---------------------------------------------------------------------------
if [[ "${CACHE_REDIS_ENABLED:-true}" == "true" ]]; then
  redis_uri="${CACHE_REDIS_URI:-}"
  if ! [[ "$redis_uri" =~ ^rediss?:// ]]; then
    warn "CACHE_REDIS_URI is empty or not a redis:// URL; Redis cache disabled, session keys are written to /evolution/instances"
    export CACHE_REDIS_ENABLED=false
  elif ! node /railway/wait-for.cjs Redis "$redis_uri" 6379 120; then
    warn "Redis is not reachable yet; Evolution API keeps reconnecting in the background"
  fi
  unset redis_uri
fi

mkdir -p /evolution/instances

log "starting Evolution API on port ${port}, public URL ${SERVER_URL}, Manager at ${SERVER_URL}/manager"
exec node --require /railway/guard.cjs dist/main.js
