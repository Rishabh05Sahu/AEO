#!/usr/bin/env bash
# Runs ON the server, detached from the SSH session that started it (deploy.sh), so a dropped
# connection never interrupts a build or rollout. Writes progress to deploys/<id>.log and the
# outcome (ok | failed) to deploys/<id>.status. Usage: rollout.sh <deploy-id>
set -uo pipefail
ID="${1:?deploy id}"
cd /opt/agp
mkdir -p deploys
LOG="deploys/$ID.log"
STATUS="deploys/$ID.status"
exec >>"$LOG" 2>&1
# One deploy at a time: a second one waits for the lock instead of building in parallel.
exec 9>/opt/agp/deploy.lock
flock 9

finish() { echo "$1" >"$STATUS"; echo "== $1"; exit 0; }
# Any failure (also inside functions: -E) or an unexpected exit records "failed" for deploy.sh.
trap 'finish failed' ERR
trap '[ -f "$STATUS" ] || echo failed >"$STATUS"' EXIT
set -eE

test -f .env.production || { echo "missing /opt/agp/.env.production"; finish failed; }
echo "== unpacking $ID"
rm -rf src && mkdir src && tar -xzf "incoming/$ID.tgz" -C src && rm -f "incoming/$ID.tgz"
if docker image inspect agp:current >/dev/null 2>&1; then docker tag agp:current agp:previous; fi
echo "== building"
docker build --progress=plain -t agp:current src
compose() { docker compose --env-file compose.env -f compose.yml "$@"; }
echo "== database"
# One-time switch from Neon to the local Postgres (ADR 0047); does nothing once switched.
./use-local-postgres.sh
compose up -d --wait postgres
# Daily compressed dump at 02:30 UTC, 14 kept (the disk itself is also snapshotted).
mkdir -p /opt/agp/backups
cron_line='30 2 * * * docker exec agp-postgres-1 pg_dump -U agp_owner -Fc agp > /opt/agp/backups/agp-$(date -u +\%F).dump 2>/dev/null && find /opt/agp/backups -name "agp-*.dump" -mtime +14 -delete'
( crontab -l 2>/dev/null | grep -v 'agp-postgres-1 pg_dump' || true; echo "$cron_line" ) | crontab -
echo "== migrating"
# The database may still be starting: retry before giving up.
for attempt in 1 2 3 4; do
  if compose run --rm -T migrate </dev/null; then break; fi
  [ "$attempt" -lt 4 ] || { echo "migration failed after $attempt attempts"; finish failed; }
  echo "migration attempt $attempt failed; retrying in 20s"
  sleep 20
done
echo "== rolling out"
compose up -d --remove-orphans web worker caddy
# The Caddyfile is a bind mount: apply edits without restarting (keeps certificates and connections).
docker exec agp-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || echo "caddy reload failed; old config kept"
for _ in $(seq 1 30); do
  if [ "$(docker inspect -f '{{.State.Health.Status}}' agp-web-1)" = healthy ]; then break; fi
  sleep 4
done
health="$(docker inspect -f '{{.State.Health.Status}}' agp-web-1)"
echo "web: $health"
compose ps
# Keep disk in check: dangling images, and build cache beyond 3 GB.
docker image prune -f >/dev/null
docker builder prune -f --keep-storage 3GB >/dev/null || true
find deploys -name '*.log' -mtime +30 -delete || true
[ "$health" = healthy ] || finish failed
finish ok
