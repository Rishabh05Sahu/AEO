-- A17: an agency's own domain for client report links (CNAME to the app). The TLS "ask" check and
-- the report page arrive without an organization; in the app.report_domain context they may read
-- the one row for that hostname, nothing else.
CREATE TABLE "report_domains" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "verified_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "report_domains_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "report_domains_domain_key" ON "report_domains"("domain");
CREATE UNIQUE INDEX "report_domains_organization_id_key" ON "report_domains"("organization_id");
ALTER TABLE "report_domains" ADD CONSTRAINT "report_domains_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE report_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_domains FORCE ROW LEVEL SECURITY;
CREATE POLICY report_domains_tenant ON report_domains FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY report_domains_by_host ON report_domains FOR SELECT
  USING (
    coalesce(current_setting('app.report_domain', true), '') <> ''
    AND domain = current_setting('app.report_domain', true)
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON report_domains TO agp_app;
