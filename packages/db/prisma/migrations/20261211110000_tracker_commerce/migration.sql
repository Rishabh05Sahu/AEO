-- C1.7: store events from the tracking script, for stores without a connected order source.
ALTER TABLE "tracked_sessions" ADD COLUMN "cart_adds" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "tracked_sessions" ADD COLUMN "checkouts" INTEGER NOT NULL DEFAULT 0;

-- A purchase reported by the website is an order of the tracking site instead of a store connection.
ALTER TABLE "store_orders" ALTER COLUMN "connection_id" DROP NOT NULL;
ALTER TABLE "store_orders" ADD COLUMN "site_id" UUID;
-- store: synced from Shopify/WooCommerce; tracker: reported by the page (not verified by a store).
ALTER TABLE "store_orders" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'store';
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_site_id_fkey"
  FOREIGN KEY ("site_id") REFERENCES "tracking_sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_one_origin"
  CHECK (("connection_id" IS NULL) <> ("site_id" IS NULL));
CREATE UNIQUE INDEX "store_orders_site_id_external_id_key" ON "store_orders"("site_id", "external_id");
