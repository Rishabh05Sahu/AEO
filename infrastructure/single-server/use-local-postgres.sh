#!/usr/bin/env bash
# One-time, ON the server: switch the app from Neon to the Postgres service in compose.yml.
# Generates the database passwords on the host (never printed), writes /opt/agp/postgres.env,
# points DATABASE_URL / DATABASE_APP_URL at the local service and keeps the previous values as
# NEON_DATABASE_URL / NEON_DATABASE_APP_URL for a later data import. Safe to rerun: it does
# nothing once switched.
set -euo pipefail
cd /opt/agp
if grep -q '^DATABASE_URL=postgresql://agp_owner:.*@postgres:5432/agp' .env.production; then
  echo "already using the local Postgres"; exit 0
fi
umask 077
cp .env.production ".env.production.bak-$(date -u +%Y%m%d%H%M%S)"
owner_pw="$(openssl rand -hex 24)"
app_pw="$(openssl rand -hex 24)"
printf 'POSTGRES_USER=agp_owner\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=agp\nAGP_APP_PASSWORD=%s\n' "$owner_pw" "$app_pw" > postgres.env
chmod 600 postgres.env
tmp="$(mktemp)"
grep -vE '^(DATABASE_URL|DATABASE_APP_URL|NEON_DATABASE_URL|NEON_DATABASE_APP_URL)=' .env.production > "$tmp"
grep -E '^DATABASE_URL=' .env.production | sed 's/^DATABASE_URL=/NEON_DATABASE_URL=/' >> "$tmp" || true
grep -E '^DATABASE_APP_URL=' .env.production | sed 's/^DATABASE_APP_URL=/NEON_DATABASE_APP_URL=/' >> "$tmp" || true
printf 'DATABASE_URL=postgresql://agp_owner:%s@postgres:5432/agp\nDATABASE_APP_URL=postgresql://agp_app:%s@postgres:5432/agp\n' "$owner_pw" "$app_pw" >> "$tmp"
install -m 600 "$tmp" .env.production
rm -f "$tmp"
echo "switched to the local Postgres (old Neon URLs kept as NEON_*)"
