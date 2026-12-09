-- CreateTable
CREATE TABLE "store_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ordered_at" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL,
    "total_micros" BIGINT NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "channel" TEXT NOT NULL,
    "ai_engine" TEXT,
    "first_channel" TEXT,
    "first_ai_engine" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "referrer_host" TEXT,
    "landing_path" TEXT,
    "journey_known" BOOLEAN NOT NULL DEFAULT false,
    "rules_version" TEXT NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_orders_organization_id_brand_id_ordered_at_idx" ON "store_orders"("organization_id", "brand_id", "ordered_at");

-- CreateIndex
CREATE UNIQUE INDEX "store_orders_connection_id_external_id_key" ON "store_orders"("connection_id", "external_id");

-- AddForeignKey
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "cms_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Tenant isolation (ADR 0005): rows are visible only inside their organization's context.
ALTER TABLE store_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY store_orders_tenant ON store_orders FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON store_orders TO agp_app;

-- The daily order-sync dispatcher lists connected Shopify stores across organizations (read only).
CREATE POLICY cms_connections_scheduler_read ON cms_connections FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
