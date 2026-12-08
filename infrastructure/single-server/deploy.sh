#!/usr/bin/env bash
# Deploys the working tree to the single server: upload source, build the image on the host,
# migrate, then roll web + workers. Usage: infrastructure/single-server/deploy.sh <host>
# Needs: ssh key (AGP_SSH_KEY, default ~/.ssh/statwide_deploy); /opt/agp/.env.production and
# /opt/agp/compose.env already on the host (see docs/operations/deployment.md).
set -euo pipefail
HOST="${1:?usage: deploy.sh <host>}"
KEY="${AGP_SSH_KEY:-$HOME/.ssh/statwide_deploy}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "ubuntu@$HOST")
ARCHIVE="$(mktemp -d)/agp-src.tgz"

echo "packing source"
tar -C "$ROOT" -czf "$ARCHIVE" \
  --exclude=node_modules --exclude=.next --exclude=.turbo --exclude=.git --exclude=.storage \
  --exclude='.env' --exclude='.env.*' --exclude=test-results --exclude=playwright-report \
  --exclude=.playwright --exclude=coverage --exclude=packages/db/src/generated .

echo "uploading"
scp -i "$KEY" -q "$ARCHIVE" "$ROOT/infrastructure/single-server/compose.yml" \
  "$ROOT/infrastructure/single-server/Caddyfile" "ubuntu@$HOST:/opt/agp/"

echo "building and rolling out on $HOST"
"${SSH[@]}" 'bash -s' <<'REMOTE'
set -euo pipefail
cd /opt/agp
test -f .env.production || { echo "missing /opt/agp/.env.production"; exit 1; }
rm -rf src && mkdir src && tar -xzf agp-src.tgz -C src && rm agp-src.tgz
if docker image inspect agp:current >/dev/null 2>&1; then docker tag agp:current agp:previous; fi
docker build -t agp:current src
compose() { docker compose --env-file compose.env -f compose.yml "$@"; }
compose run --rm -T migrate </dev/null
compose up -d --remove-orphans web worker caddy
for i in $(seq 1 30); do
  if [ "$(docker inspect -f '{{.State.Health.Status}}' agp-web-1)" = healthy ]; then break; fi
  sleep 4
done
docker inspect -f 'web: {{.State.Health.Status}}' agp-web-1
compose ps
docker image prune -f >/dev/null
REMOTE
echo "done"
