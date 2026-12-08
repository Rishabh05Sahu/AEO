-- CreateEnum
CREATE TYPE "watched_page_kind" AS ENUM ('pricing', 'features', 'changelog', 'integrations', 'landing', 'other');

-- CreateTable
CREATE TABLE "competitor_pages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "kind" "watched_page_kind" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "next_check_at" TIMESTAMP(3) NOT NULL,
    "last_checked_at" TIMESTAMP(3),
    "last_status" TEXT,
    "last_change_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitor_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitor_page_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "job_run_id" UUID NOT NULL,
    "fetched_at" TIMESTAMP(3) NOT NULL,
    "http_status" INTEGER NOT NULL,
    "final_url" TEXT NOT NULL,
    "title" TEXT,
    "content_hash" TEXT NOT NULL,
    "line_count" INTEGER NOT NULL,
    "text_key" TEXT NOT NULL,
    "raw_key" TEXT NOT NULL,

    CONSTRAINT "competitor_page_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitor_page_changes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "before_snapshot_id" UUID NOT NULL,
    "after_snapshot_id" UUID NOT NULL,
    "added_lines" TEXT[],
    "removed_lines" TEXT[],
    "added_count" INTEGER NOT NULL,
    "removed_count" INTEGER NOT NULL,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competitor_page_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competitor_pages_is_active_next_check_at_idx" ON "competitor_pages"("is_active", "next_check_at");

-- CreateIndex
CREATE INDEX "competitor_pages_organization_id_brand_id_idx" ON "competitor_pages"("organization_id", "brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "competitor_pages_competitor_id_url_key" ON "competitor_pages"("competitor_id", "url");

-- CreateIndex
CREATE INDEX "competitor_page_snapshots_page_id_fetched_at_idx" ON "competitor_page_snapshots"("page_id", "fetched_at" DESC);

-- CreateIndex
CREATE INDEX "competitor_page_snapshots_organization_id_idx" ON "competitor_page_snapshots"("organization_id");

-- CreateIndex
CREATE INDEX "competitor_page_changes_organization_id_brand_id_detected_a_idx" ON "competitor_page_changes"("organization_id", "brand_id", "detected_at" DESC);

-- CreateIndex
CREATE INDEX "competitor_page_changes_page_id_idx" ON "competitor_page_changes"("page_id");

-- AddForeignKey
ALTER TABLE "competitor_pages" ADD CONSTRAINT "competitor_pages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_pages" ADD CONSTRAINT "competitor_pages_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_pages" ADD CONSTRAINT "competitor_pages_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_snapshots" ADD CONSTRAINT "competitor_page_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_snapshots" ADD CONSTRAINT "competitor_page_snapshots_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_changes" ADD CONSTRAINT "competitor_page_changes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_changes" ADD CONSTRAINT "competitor_page_changes_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "competitor_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_changes" ADD CONSTRAINT "competitor_page_changes_before_snapshot_id_fkey" FOREIGN KEY ("before_snapshot_id") REFERENCES "competitor_page_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_page_changes" ADD CONSTRAINT "competitor_page_changes_after_snapshot_id_fkey" FOREIGN KEY ("after_snapshot_id") REFERENCES "competitor_page_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Watched pages: tenant CRUD, plus SELECT-only for the scheduler context (ids and timing).
-- Snapshots and changes are evidence: tenant read and insert only.
-- ---------------------------------------------------------------------------
ALTER TABLE competitor_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_pages FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_pages_tenant ON competitor_pages FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY competitor_pages_scheduler_read ON competitor_pages FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
GRANT SELECT, INSERT, UPDATE, DELETE ON competitor_pages TO agp_app;

ALTER TABLE competitor_page_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_page_snapshots FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_page_snapshots_tenant ON competitor_page_snapshots FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON competitor_page_snapshots TO agp_app;

ALTER TABLE competitor_page_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_page_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_page_changes_tenant ON competitor_page_changes FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON competitor_page_changes TO agp_app;
