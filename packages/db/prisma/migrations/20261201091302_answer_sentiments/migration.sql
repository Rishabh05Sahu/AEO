-- CreateEnum
CREATE TYPE "sentiment_label" AS ENUM ('positive', 'neutral', 'negative', 'mixed');

-- CreateTable
CREATE TABLE "answer_sentiments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "competitor_id" UUID,
    "entity_key" TEXT NOT NULL,
    "entity_name" TEXT NOT NULL,
    "label" "sentiment_label" NOT NULL,
    "descriptors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "excerpt" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "classifier_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_sentiments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "answer_sentiments_organization_id_brand_id_created_at_idx" ON "answer_sentiments"("organization_id", "brand_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "answer_sentiments_snapshot_id_entity_key_key" ON "answer_sentiments"("snapshot_id", "entity_key");

-- AddForeignKey
ALTER TABLE "answer_sentiments" ADD CONSTRAINT "answer_sentiments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_sentiments" ADD CONSTRAINT "answer_sentiments_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_sentiments" ADD CONSTRAINT "answer_sentiments_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_sentiments" ADD CONSTRAINT "answer_sentiments_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Derived, model-estimated evidence: tenants read and insert; never updated or deleted
-- by the app (a new classifier version adds rows for new snapshots only).
-- ---------------------------------------------------------------------------
ALTER TABLE answer_sentiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_sentiments FORCE ROW LEVEL SECURITY;
CREATE POLICY answer_sentiments_tenant ON answer_sentiments FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT ON answer_sentiments TO agp_app;
