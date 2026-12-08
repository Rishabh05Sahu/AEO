-- AlterTable
ALTER TABLE "ad_accounts" ADD COLUMN     "connection_id" UUID,
ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "last_synced_at" TIMESTAMP(3),
ADD COLUMN     "sync_error" TEXT;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "meta_event_error" TEXT,
ADD COLUMN     "meta_event_status" TEXT;

-- CreateTable
CREATE TABLE "ad_platform_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "external_user_id" TEXT NOT NULL,
    "external_user_name" TEXT,
    "secret" TEXT,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ok',
    "status_message" TEXT,
    "pixel_id" TEXT,
    "capi_enabled" BOOLEAN NOT NULL DEFAULT false,
    "capi_test_code" TEXT,
    "lead_page_id" TEXT,
    "lead_page_name" TEXT,
    "page_secret" TEXT,
    "audience_id" TEXT,
    "audience_synced_at" TIMESTAMP(3),
    "audience_size" INTEGER,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ad_platform_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ad_platform_connections_lead_page_id_idx" ON "ad_platform_connections"("lead_page_id");

-- CreateIndex
CREATE UNIQUE INDEX "ad_platform_connections_brand_id_platform_key" ON "ad_platform_connections"("brand_id", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "leads_site_id_external_id_key" ON "leads"("site_id", "external_id");

-- AddForeignKey
ALTER TABLE "ad_accounts" ADD CONSTRAINT "ad_accounts_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "ad_platform_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_platform_connections" ADD CONSTRAINT "ad_platform_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_platform_connections" ADD CONSTRAINT "ad_platform_connections_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Tenant isolation (ADR 0005).
ALTER TABLE ad_platform_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_platform_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_platform_connections_tenant ON ad_platform_connections FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
-- The daily spend-sync dispatcher reads which linked accounts exist (read-only, ADR 0043).
CREATE POLICY ad_accounts_scheduler_read ON ad_accounts FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
-- A signed Meta Lead Ads webhook names only a page id: in that context the one connection that
-- subscribed this page is readable (to learn its organization), nothing else and nothing writable.
CREATE POLICY ad_platform_connections_meta_page ON ad_platform_connections FOR SELECT
  USING (
    coalesce(current_setting('app.meta_page', true), '') <> ''
    AND platform = 'meta' AND lead_page_id = current_setting('app.meta_page', true)
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON ad_platform_connections TO agp_app;
