-- C2.5: the website assistant links products with an add-to-cart link (Shopify cart permalink),
-- which needs a variant id; out-of-stock products get no cart link.
ALTER TABLE "catalog_products" ADD COLUMN "cart_variant_id" TEXT;
ALTER TABLE "catalog_products" ADD COLUMN "available" BOOLEAN NOT NULL DEFAULT true;
