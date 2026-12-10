#!/bin/sh
# Runs once, when the production database volume is first created (docker-entrypoint-initdb.d).
# The runtime role cannot bypass RLS and owns nothing (ADR 0005); its password comes from
# /opt/agp/postgres.env on the host and never appears in the repository.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$AGP_APP_PASSWORD" <<'SQL'
CREATE ROLE agp_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE agp TO agp_app;
SQL
