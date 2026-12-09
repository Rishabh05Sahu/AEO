-- A8: log drains. A host (Vercel log drain, Cloudflare Logpush, any JSON source) pushes request
-- logs to a secret per-brand URL. Only AI crawler and AI referral requests are kept, in hourly
-- batches that the existing log import pipeline aggregates and then deletes.
CREATE TABLE "log_drains" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "verify_code" TEXT,
    "created_by_id" UUID,
    "last_received_at" TIMESTAMP(3),
    "received_total" INTEGER NOT NULL DEFAULT 0,
    "kept_total" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "log_drains_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "log_drains_token_hash_key" ON "log_drains"("token_hash");
CREATE INDEX "log_drains_organization_id_brand_id_idx" ON "log_drains"("organization_id", "brand_id");
ALTER TABLE "log_drains" ADD CONSTRAINT "log_drains_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "log_drains" ADD CONSTRAINT "log_drains_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "log_drain_batches" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "drain_id" UUID NOT NULL,
    "hour" TIMESTAMP(3) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "lines" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "log_drain_batches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "log_drain_batches_drain_id_hour_idx" ON "log_drain_batches"("drain_id", "hour");
ALTER TABLE "log_drain_batches" ADD CONSTRAINT "log_drain_batches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "log_drain_batches" ADD CONSTRAINT "log_drain_batches_drain_id_fkey" FOREIGN KEY ("drain_id") REFERENCES "log_drains"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "log_imports" ADD COLUMN "drain_id" UUID;
ALTER TABLE "log_imports" ADD CONSTRAINT "log_imports_drain_id_fkey" FOREIGN KEY ("drain_id") REFERENCES "log_drains"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE log_drains ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_drains FORCE ROW LEVEL SECURITY;
CREATE POLICY log_drains_tenant ON log_drains FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
-- A push arrives without an organization: in the app.drain_token_hash context it may read the one
-- drain whose hash matches (to learn its organization and brand), nothing else.
CREATE POLICY log_drains_by_hash ON log_drains FOR SELECT
  USING (
    coalesce(current_setting('app.drain_token_hash', true), '') <> ''
    AND token_hash = current_setting('app.drain_token_hash', true)
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON log_drains TO agp_app;

ALTER TABLE log_drain_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_drain_batches FORCE ROW LEVEL SECURITY;
CREATE POLICY log_drain_batches_tenant ON log_drain_batches FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
-- The hourly flush lists which drains have finished hours (ids, organizations, hours only).
CREATE POLICY log_drain_batches_scheduler_read ON log_drain_batches FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
GRANT SELECT, INSERT, UPDATE, DELETE ON log_drain_batches TO agp_app;
