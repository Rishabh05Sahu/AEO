-- CreateTable
CREATE TABLE "website_pages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "page_type" TEXT NOT NULL,
    "last_modified" TIMESTAMP(3),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_run_id" UUID NOT NULL,

    CONSTRAINT "website_pages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "website_pages_organization_id_brand_id_last_seen_run_id_pag_idx" ON "website_pages"("organization_id", "brand_id", "last_seen_run_id", "page_type");

-- CreateIndex
CREATE UNIQUE INDEX "website_pages_brand_id_url_key" ON "website_pages"("brand_id", "url");

-- AddForeignKey
ALTER TABLE "website_pages" ADD CONSTRAINT "website_pages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_pages" ADD CONSTRAINT "website_pages_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS: tenant-scoped. Rows are replaced in place by each inventory run (upsert); the app may
-- delete them only through brand deletion (cascade), so no DELETE grant.
ALTER TABLE website_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE website_pages FORCE ROW LEVEL SECURITY;
CREATE POLICY website_pages_tenant ON website_pages
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE ON website_pages TO agp_app;
