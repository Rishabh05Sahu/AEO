-- CreateEnum
CREATE TYPE "answer_change_kind" AS ENUM ('brand_lost', 'brand_gained', 'position_changed', 'competitors_changed', 'sources_changed');

-- CreateTable
CREATE TABLE "answer_changes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "prompt_id" UUID NOT NULL,
    "engine" TEXT NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "previous_snapshot_id" UUID NOT NULL,
    "kind" "answer_change_kind" NOT NULL,
    "brand_position_before" INTEGER,
    "brand_position_after" INTEGER,
    "competitors_added" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "competitors_removed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "domains_added" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "domains_removed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "answer_changes_snapshot_id_key" ON "answer_changes"("snapshot_id");

-- CreateIndex
CREATE INDEX "answer_changes_brand_id_created_at_idx" ON "answer_changes"("brand_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "answer_changes_organization_id_idx" ON "answer_changes"("organization_id");

-- AddForeignKey
ALTER TABLE "answer_changes" ADD CONSTRAINT "answer_changes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_changes" ADD CONSTRAINT "answer_changes_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_changes" ADD CONSTRAINT "answer_changes_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_changes" ADD CONSTRAINT "answer_changes_previous_snapshot_id_fkey" FOREIGN KEY ("previous_snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (docs/database/tenant-isolation.md §6).
ALTER TABLE answer_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY answer_changes_tenant ON answer_changes FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

-- Changes are derived evidence: written once by the worker, never edited by the app.
GRANT SELECT, INSERT ON answer_changes TO agp_app;
