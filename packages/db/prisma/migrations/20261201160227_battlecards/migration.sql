-- CreateTable
CREATE TABLE "battlecards" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "bullets" JSONB NOT NULL,
    "dropped" JSONB NOT NULL,
    "error_message" TEXT,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "writer_version" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "battlecards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "battlecards_organization_id_brand_id_competitor_id_created__idx" ON "battlecards"("organization_id", "brand_id", "competitor_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "battlecards" ADD CONSTRAINT "battlecards_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battlecards" ADD CONSTRAINT "battlecards_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS. Battlecards are a history of generated, verified documents: tenant read and insert only.
ALTER TABLE battlecards ENABLE ROW LEVEL SECURITY;
ALTER TABLE battlecards FORCE ROW LEVEL SECURITY;
CREATE POLICY battlecards_tenant ON battlecards FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON battlecards TO agp_app;
