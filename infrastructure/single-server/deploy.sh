#!/usr/bin/env bash
# Deploys the working tree to the single server. Usage: infrastructure/single-server/deploy.sh <host>
# Uploads the source, then starts rollout.sh ON the server detached from this session (build,
# migrate, roll web + workers) and follows its log with short, retried SSH calls. A dropped
# connection therefore never interrupts a deploy; rerunning this script while one is running waits.
# Needs: ssh key (AGP_SSH_KEY, default ~/.ssh/statwide_deploy); /opt/agp/.env.production and
# /opt/agp/compose.env already on the host (see docs/operations/deployment.md).
set -euo pipefail
HOST="${1:?usage: deploy.sh <host>}"
KEY="${AGP_SSH_KEY:-$HOME/.ssh/statwide_deploy}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OPTS=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4)
ID="$(date -u +%Y%m%d%H%M%S)-$$"
ARCHIVE="$(mktemp -d)/$ID.tgz"

# Retries a command up to 5 times (network blips), with a growing pause.
retry() {
  local n=1
  until "$@"; do
    if [ "$n" -ge 5 ]; then return 1; fi
    echo "  (connection problem, retrying in $((n * 5))s)" >&2
    sleep $((n * 5))
    n=$((n + 1))
  done
}
remote() { ssh "${OPTS[@]}" "ubuntu@$HOST" "$@"; }

echo "packing source"
tar -C "$ROOT" -czf "$ARCHIVE" \
  --exclude=node_modules --exclude=.next --exclude=.turbo --exclude=.git --exclude=.storage \
  --exclude='.env' --exclude='.env.*' --exclude=test-results --exclude=playwright-report \
  --exclude=.playwright --exclude=coverage --exclude=packages/db/src/generated .
SUM="$(sha256sum "$ARCHIVE" | cut -d' ' -f1)"

echo "uploading ($(du -h "$ARCHIVE" | cut -f1))"
retry remote 'mkdir -p /opt/agp/incoming /opt/agp/deploys'
upload() {
  scp "${OPTS[@]}" -q "$ARCHIVE" "ubuntu@$HOST:/opt/agp/incoming/$ID.tgz" &&
    scp "${OPTS[@]}" -q "$ROOT/infrastructure/single-server/compose.yml" \
      "$ROOT/infrastructure/single-server/Caddyfile" "$ROOT/infrastructure/single-server/rollout.sh" \
      "$ROOT/infrastructure/single-server/use-local-postgres.sh" "ubuntu@$HOST:/opt/agp/" &&
    scp "${OPTS[@]}" -q -r "$ROOT/infrastructure/single-server/postgres-init" "ubuntu@$HOST:/opt/agp/" &&
    [ "$(remote "sha256sum /opt/agp/incoming/$ID.tgz | cut -d' ' -f1")" = "$SUM" ]
}
retry upload

echo "starting rollout $ID on $HOST (runs on the server; safe if this connection drops)"
retry remote "cd /opt/agp && sed -i 's/\r$//' rollout.sh use-local-postgres.sh postgres-init/*.sh && chmod +x rollout.sh use-local-postgres.sh postgres-init/*.sh && (nohup setsid ./rollout.sh $ID >/dev/null 2>&1 < /dev/null &) && sleep 2 && test -f deploys/$ID.log && echo started"

# Follow the server-side log until the status file appears (up to 30 minutes).
shown=0
for _ in $(seq 1 360); do
  sleep 5
  out="$(retry remote "cd /opt/agp/deploys && tail -n +$((shown + 1)) $ID.log 2>/dev/null; echo '@@'; cat $ID.status 2>/dev/null || true")" || continue
  lines="${out%@@*}"
  status="$(printf '%s' "${out##*@@}" | tr -d '[:space:]')"
  if [ -n "$lines" ]; then
    printf '%s' "$lines" | grep -E '^(== |web: |#[0-9]+ (DONE|ERROR)|ERROR|NAME|agp-)' || true
    shown=$((shown + $(printf '%s' "$lines" | wc -l)))
  fi
  if [ "$status" = ok ]; then echo "done"; exit 0; fi
  if [ "$status" = failed ]; then
    echo "rollout failed; last lines of /opt/agp/deploys/$ID.log:"
    retry remote "tail -n 40 /opt/agp/deploys/$ID.log" || true
    exit 1
  fi
done
echo "still running after 30 minutes; check /opt/agp/deploys/$ID.log on the server"
exit 1
