-- CreateEnum
CREATE TYPE "suggestion_decision" AS ENUM ('tracked', 'dismissed');

-- CreateTable
CREATE TABLE "answer_entity_scans" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "found" INTEGER NOT NULL,
    "dropped" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "extractor_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_entity_scans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer_entities" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "scan_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,

    CONSTRAINT "answer_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitor_suggestions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "decision" "suggestion_decision" NOT NULL,
    "competitor_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competitor_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "answer_entity_scans_snapshot_id_key" ON "answer_entity_scans"("snapshot_id");

-- CreateIndex
CREATE INDEX "answer_entity_scans_organization_id_brand_id_idx" ON "answer_entity_scans"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "answer_entities_brand_id_key_idx" ON "answer_entities"("brand_id", "key");

-- CreateIndex
CREATE INDEX "answer_entities_organization_id_idx" ON "answer_entities"("organization_id");

-- CreateIndex
CREATE INDEX "competitor_suggestions_organization_id_idx" ON "competitor_suggestions"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "competitor_suggestions_brand_id_key_key" ON "competitor_suggestions"("brand_id", "key");

-- AddForeignKey
ALTER TABLE "answer_entity_scans" ADD CONSTRAINT "answer_entity_scans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_entity_scans" ADD CONSTRAINT "answer_entity_scans_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_entities" ADD CONSTRAINT "answer_entities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_entities" ADD CONSTRAINT "answer_entities_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "answer_entity_scans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_suggestions" ADD CONSTRAINT "competitor_suggestions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Scans: tenant read/insert, plus update so a failed scan can be retried.
-- Found entities are evidence (insert only). Decisions are tenant read/insert/update.
-- ---------------------------------------------------------------------------
ALTER TABLE answer_entity_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_entity_scans FORCE ROW LEVEL SECURITY;
CREATE POLICY answer_entity_scans_tenant ON answer_entity_scans FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON answer_entity_scans TO agp_app;

ALTER TABLE answer_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_entities FORCE ROW LEVEL SECURITY;
CREATE POLICY answer_entities_tenant ON answer_entities FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON answer_entities TO agp_app;

ALTER TABLE competitor_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_suggestions_tenant ON competitor_suggestions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON competitor_suggestions TO agp_app;
