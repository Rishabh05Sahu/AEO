-- CreateTable
CREATE TABLE "product_mentions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "matched_text" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "cited" BOOLEAN NOT NULL,
    "stated_price" DECIMAL(14,2),
    "stated_currency" TEXT,
    "price_status" TEXT NOT NULL,
    "excerpt" TEXT,
    "rules_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_mentions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_mentions_organization_id_brand_id_product_id_idx" ON "product_mentions"("organization_id", "brand_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_mentions_snapshot_id_product_id_key" ON "product_mentions"("snapshot_id", "product_id");

-- AddForeignKey
ALTER TABLE "product_mentions" ADD CONSTRAINT "product_mentions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_mentions" ADD CONSTRAINT "product_mentions_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_mentions" ADD CONSTRAINT "product_mentions_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_mentions" ADD CONSTRAINT "product_mentions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "catalog_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security (ADR 0005).
ALTER TABLE product_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_mentions FORCE ROW LEVEL SECURITY;
CREATE POLICY product_mentions_tenant ON product_mentions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON product_mentions TO agp_app;
