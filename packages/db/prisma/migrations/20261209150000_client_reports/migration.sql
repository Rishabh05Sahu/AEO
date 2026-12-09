-- A17: white-label client report links. An agency shares a brand's read-only report under its own
-- name, colour and logo. Only a hash of the link token is stored.
ALTER TABLE "organizations" ADD COLUMN "report_name" TEXT;
ALTER TABLE "organizations" ADD COLUMN "report_color" TEXT;
ALTER TABLE "organizations" ADD COLUMN "report_logo_url" TEXT;

CREATE TABLE "report_links" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "include_revenue" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "last_viewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "report_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "report_links_token_hash_key" ON "report_links"("token_hash");
CREATE INDEX "report_links_organization_id_brand_id_idx" ON "report_links"("organization_id", "brand_id");
ALTER TABLE "report_links" ADD CONSTRAINT "report_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "report_links" ADD CONSTRAINT "report_links_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE report_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_links FORCE ROW LEVEL SECURITY;
CREATE POLICY report_links_tenant ON report_links FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
-- A visitor with a report link arrives without an organization: in the app.report_token_hash
-- context it may read the one link whose hash matches (to learn its organization), nothing else.
CREATE POLICY report_links_by_hash ON report_links FOR SELECT
  USING (
    coalesce(current_setting('app.report_token_hash', true), '') <> ''
    AND token_hash = current_setting('app.report_token_hash', true)
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON report_links TO agp_app;
