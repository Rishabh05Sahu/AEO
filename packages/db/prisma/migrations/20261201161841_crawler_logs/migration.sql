-- CreateTable
CREATE TABLE "log_imports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "lines" INTEGER NOT NULL DEFAULT 0,
    "parsed" INTEGER NOT NULL DEFAULT 0,
    "crawler_hits" INTEGER NOT NULL DEFAULT 0,
    "referral_visits" INTEGER NOT NULL DEFAULT 0,
    "first_seen" TIMESTAMP(3),
    "last_seen" TIMESTAMP(3),
    "error_message" TEXT,
    "storage_key" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "log_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crawler_days" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "crawler" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "verification" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "ok_2xx" INTEGER NOT NULL,
    "redirect_3xx" INTEGER NOT NULL,
    "client_4xx" INTEGER NOT NULL,
    "server_5xx" INTEGER NOT NULL,

    CONSTRAINT "crawler_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crawler_paths" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "crawler" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "last_status" INTEGER NOT NULL,
    "last_seen" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crawler_paths_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_referrals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "visits" INTEGER NOT NULL,

    CONSTRAINT "ai_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "log_imports_organization_id_brand_id_created_at_idx" ON "log_imports"("organization_id", "brand_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "crawler_days_organization_id_brand_id_day_idx" ON "crawler_days"("organization_id", "brand_id", "day");

-- CreateIndex
CREATE INDEX "crawler_paths_organization_id_brand_id_crawler_idx" ON "crawler_paths"("organization_id", "brand_id", "crawler");

-- CreateIndex
CREATE INDEX "ai_referrals_organization_id_brand_id_day_idx" ON "ai_referrals"("organization_id", "brand_id", "day");

-- AddForeignKey
ALTER TABLE "log_imports" ADD CONSTRAINT "log_imports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "log_imports" ADD CONSTRAINT "log_imports_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crawler_days" ADD CONSTRAINT "crawler_days_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crawler_days" ADD CONSTRAINT "crawler_days_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "log_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crawler_paths" ADD CONSTRAINT "crawler_paths_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crawler_paths" ADD CONSTRAINT "crawler_paths_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "log_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_referrals" ADD CONSTRAINT "ai_referrals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_referrals" ADD CONSTRAINT "ai_referrals_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "log_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Imports: tenant CRUD (a wrong upload can be deleted, with its aggregates).
-- Aggregates are derived: tenant read and insert; removed only through their import.
-- ---------------------------------------------------------------------------
ALTER TABLE log_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_imports FORCE ROW LEVEL SECURITY;
CREATE POLICY log_imports_tenant ON log_imports FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON log_imports TO agp_app;

ALTER TABLE crawler_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawler_days FORCE ROW LEVEL SECURITY;
CREATE POLICY crawler_days_tenant ON crawler_days FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON crawler_days TO agp_app;

ALTER TABLE crawler_paths ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawler_paths FORCE ROW LEVEL SECURITY;
CREATE POLICY crawler_paths_tenant ON crawler_paths FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON crawler_paths TO agp_app;

ALTER TABLE ai_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_referrals FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_referrals_tenant ON ai_referrals FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON ai_referrals TO agp_app;
