-- Row-Level Security and runtime grants (ADR 0005, docs/database/tenant-isolation.md).
-- The runtime role "agp_app" must exist before this migration runs (created by infrastructure).

-- Context accessors. Settings are transaction-local (set_config(..., true)) and read with
-- missing_ok = true, so an unset context yields NULL and every policy below fails closed.
CREATE FUNCTION app_current_org_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;

CREATE FUNCTION app_current_user_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

-- organizations: visible in its own tenant context, or to a member resolving their organizations.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY organizations_select ON organizations FOR SELECT USING (
  id = app_current_org_id()
  OR id IN (SELECT organization_id FROM memberships WHERE user_id = app_current_user_id())
);
CREATE POLICY organizations_insert ON organizations FOR INSERT WITH CHECK (id = app_current_org_id());
CREATE POLICY organizations_update ON organizations FOR UPDATE
  USING (id = app_current_org_id()) WITH CHECK (id = app_current_org_id());
CREATE POLICY organizations_delete ON organizations FOR DELETE USING (id = app_current_org_id());

-- memberships: a user may read their own memberships before a tenant context exists.
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_select ON memberships FOR SELECT USING (
  organization_id = app_current_org_id() OR user_id = app_current_user_id()
);
CREATE POLICY memberships_write ON memberships FOR ALL
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- Plain tenant-owned tables.
ALTER TABLE brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE brands FORCE ROW LEVEL SECURITY;
CREATE POLICY brands_tenant ON brands FOR ALL
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY job_runs_tenant ON job_runs FOR ALL
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_tenant ON audit_logs FOR ALL
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- Runtime grants. New tables must be granted explicitly; a missing grant fails loudly.
GRANT USAGE ON SCHEMA public TO agp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, accounts, verifications TO agp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations, memberships, brands, job_runs TO agp_app;
-- Audit logs are append-only for the application.
GRANT SELECT, INSERT ON audit_logs TO agp_app;
GRANT EXECUTE ON FUNCTION app_current_org_id(), app_current_user_id() TO agp_app;

-- pg-boss keeps queue state (job ids only, no tenant data) in its own schema and creates its
-- tables there at startup. Plain grants (not AUTHORIZATION) so managed-Postgres owner roles that
-- are not superusers (Neon, RDS) can run this migration.
CREATE SCHEMA IF NOT EXISTS pgboss;
GRANT USAGE, CREATE ON SCHEMA pgboss TO agp_app;
