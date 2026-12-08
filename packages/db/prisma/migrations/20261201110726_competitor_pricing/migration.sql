-- CreateEnum
CREATE TYPE "price_kind" AS ENUM ('paid', 'free', 'custom', 'unknown');

-- CreateEnum
CREATE TYPE "pricing_change_kind" AS ENUM ('plan_added', 'plan_removed', 'price_changed');

-- CreateTable
CREATE TABLE "pricing_extractions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "plans_found" INTEGER NOT NULL,
    "dropped" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "extractor_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_plans" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "extraction_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price_text" TEXT,
    "kind" "price_kind" NOT NULL,
    "amount" DECIMAL(12,2),
    "currency" TEXT,
    "period" TEXT,
    "per_unit" TEXT,
    "evidence_lines" INTEGER[],

    CONSTRAINT "pricing_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_changes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "before_extraction_id" UUID NOT NULL,
    "after_extraction_id" UUID NOT NULL,
    "kind" "pricing_change_kind" NOT NULL,
    "plan_name" TEXT NOT NULL,
    "before_text" TEXT,
    "after_text" TEXT,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pricing_extractions_snapshot_id_key" ON "pricing_extractions"("snapshot_id");

-- CreateIndex
CREATE INDEX "pricing_extractions_page_id_created_at_idx" ON "pricing_extractions"("page_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "pricing_extractions_organization_id_brand_id_idx" ON "pricing_extractions"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "pricing_plans_extraction_id_idx" ON "pricing_plans"("extraction_id");

-- CreateIndex
CREATE INDEX "pricing_plans_organization_id_idx" ON "pricing_plans"("organization_id");

-- CreateIndex
CREATE INDEX "pricing_changes_organization_id_brand_id_detected_at_idx" ON "pricing_changes"("organization_id", "brand_id", "detected_at" DESC);

-- AddForeignKey
ALTER TABLE "pricing_extractions" ADD CONSTRAINT "pricing_extractions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_extractions" ADD CONSTRAINT "pricing_extractions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_extractions" ADD CONSTRAINT "pricing_extractions_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "competitor_page_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_plans" ADD CONSTRAINT "pricing_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_plans" ADD CONSTRAINT "pricing_plans_extraction_id_fkey" FOREIGN KEY ("extraction_id") REFERENCES "pricing_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_changes" ADD CONSTRAINT "pricing_changes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_changes" ADD CONSTRAINT "pricing_changes_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_changes" ADD CONSTRAINT "pricing_changes_before_extraction_id_fkey" FOREIGN KEY ("before_extraction_id") REFERENCES "pricing_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_changes" ADD CONSTRAINT "pricing_changes_after_extraction_id_fkey" FOREIGN KEY ("after_extraction_id") REFERENCES "pricing_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Extractions: tenant read/insert, plus update so a failed extraction can be retried.
-- Plans and pricing changes are evidence: tenant read and insert only.
-- ---------------------------------------------------------------------------
ALTER TABLE pricing_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_extractions FORCE ROW LEVEL SECURITY;
CREATE POLICY pricing_extractions_tenant ON pricing_extractions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON pricing_extractions TO agp_app;

ALTER TABLE pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY pricing_plans_tenant ON pricing_plans FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON pricing_plans TO agp_app;

ALTER TABLE pricing_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY pricing_changes_tenant ON pricing_changes FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON pricing_changes TO agp_app;
