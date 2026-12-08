-- CreateEnum
CREATE TYPE "fact_kind" AS ENUM ('feature', 'integration');

-- CreateEnum
CREATE TYPE "fact_change" AS ENUM ('added', 'removed');

-- CreateTable
CREATE TABLE "fact_extractions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "facts_found" INTEGER NOT NULL,
    "dropped" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "extractor_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fact_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_facts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "extraction_id" UUID NOT NULL,
    "kind" "fact_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "line" INTEGER NOT NULL,

    CONSTRAINT "page_facts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fact_changes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "before_extraction_id" UUID NOT NULL,
    "after_extraction_id" UUID NOT NULL,
    "kind" "fact_kind" NOT NULL,
    "change" "fact_change" NOT NULL,
    "name" TEXT NOT NULL,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fact_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fact_extractions_snapshot_id_key" ON "fact_extractions"("snapshot_id");

-- CreateIndex
CREATE INDEX "fact_extractions_page_id_created_at_idx" ON "fact_extractions"("page_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "fact_extractions_organization_id_brand_id_competitor_id_idx" ON "fact_extractions"("organization_id", "brand_id", "competitor_id");

-- CreateIndex
CREATE INDEX "page_facts_extraction_id_idx" ON "page_facts"("extraction_id");

-- CreateIndex
CREATE INDEX "page_facts_organization_id_idx" ON "page_facts"("organization_id");

-- CreateIndex
CREATE INDEX "fact_changes_organization_id_brand_id_detected_at_idx" ON "fact_changes"("organization_id", "brand_id", "detected_at" DESC);

-- AddForeignKey
ALTER TABLE "fact_extractions" ADD CONSTRAINT "fact_extractions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_extractions" ADD CONSTRAINT "fact_extractions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_extractions" ADD CONSTRAINT "fact_extractions_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "competitor_page_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_facts" ADD CONSTRAINT "page_facts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_facts" ADD CONSTRAINT "page_facts_extraction_id_fkey" FOREIGN KEY ("extraction_id") REFERENCES "fact_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_changes" ADD CONSTRAINT "fact_changes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_changes" ADD CONSTRAINT "fact_changes_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_changes" ADD CONSTRAINT "fact_changes_before_extraction_id_fkey" FOREIGN KEY ("before_extraction_id") REFERENCES "fact_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_changes" ADD CONSTRAINT "fact_changes_after_extraction_id_fkey" FOREIGN KEY ("after_extraction_id") REFERENCES "fact_extractions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Extractions: tenant read/insert, plus update so a failed extraction can be retried.
-- Facts and fact changes are evidence: tenant read and insert only.
-- ---------------------------------------------------------------------------
ALTER TABLE fact_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_extractions FORCE ROW LEVEL SECURITY;
CREATE POLICY fact_extractions_tenant ON fact_extractions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON fact_extractions TO agp_app;

ALTER TABLE page_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_facts FORCE ROW LEVEL SECURITY;
CREATE POLICY page_facts_tenant ON page_facts FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON page_facts TO agp_app;

ALTER TABLE fact_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY fact_changes_tenant ON fact_changes FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON fact_changes TO agp_app;
