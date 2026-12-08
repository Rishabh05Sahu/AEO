-- AlterTable
ALTER TABLE "cms_connections" ADD COLUMN     "config" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "content_publications" ADD COLUMN     "remote_ref" TEXT;

-- CreateTable
CREATE TABLE "catalog_products" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "url" TEXT,
    "status" TEXT NOT NULL,
    "price_min" DECIMAL(14,2),
    "price_max" DECIMAL(14,2),
    "currency" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "platform_updated_at" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "catalog_products_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "catalog_products_organization_id_brand_id_idx" ON "catalog_products"("organization_id", "brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_products_connection_id_external_id_key" ON "catalog_products"("connection_id", "external_id");

-- AddForeignKey
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "cms_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE catalog_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_products FORCE ROW LEVEL SECURITY;
CREATE POLICY catalog_products_tenant ON catalog_products FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON catalog_products TO agp_app;

-- Shopify webhooks (signature verified by the caller) arrive without an organization. In that
-- context only the named shop's connections and their catalog rows are visible, to disconnect
-- them (app/uninstalled) or erase them (shop/redact).
CREATE POLICY cms_connections_shopify_webhook ON cms_connections FOR ALL
  USING (
    coalesce(current_setting('app.shopify_shop', true), '') <> ''
    AND kind = 'shopify' AND site_url = 'https://' || current_setting('app.shopify_shop', true)
  )
  -- Updates may only keep the row in the same shop (and organization: the column is not changed by code).
  WITH CHECK (
    coalesce(current_setting('app.shopify_shop', true), '') <> ''
    AND kind = 'shopify' AND site_url = 'https://' || current_setting('app.shopify_shop', true)
  );
-- Only in webhook context (the setting is empty otherwise): policies are OR-ed, so without this
-- guard a tenant could write rows labelled with another organization through their own connection.
CREATE POLICY catalog_products_shopify_webhook ON catalog_products FOR ALL
  USING (
    coalesce(current_setting('app.shopify_shop', true), '') <> ''
    AND connection_id IN (SELECT id FROM cms_connections WHERE kind = 'shopify'
      AND site_url = 'https://' || current_setting('app.shopify_shop', true))
  )
  WITH CHECK (false);
