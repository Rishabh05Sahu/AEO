-- CreateTable
CREATE TABLE "competitor_ad_sources" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "page_ids" TEXT[],
    "countries" TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "next_sync_at" TIMESTAMP(3) NOT NULL,
    "last_sync_at" TIMESTAMP(3),
    "last_status" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitor_ad_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitor_ads" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "external_id" TEXT,
    "page_name" TEXT,
    "bodies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "titles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "descriptions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "captions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "link_url" TEXT,
    "snapshot_url" TEXT,
    "publisher_platforms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "delivery_start" TIMESTAMP(3),
    "delivery_stop" TIMESTAMP(3),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "screenshot_key" TEXT,
    "screenshot_type" TEXT,
    "notes" TEXT,
    "captured_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competitor_ads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_creative_sets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "brief" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "engine" TEXT,
    "model" TEXT,
    "writer_version" TEXT,
    "dropped" JSONB NOT NULL DEFAULT '{}',
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ad_creative_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_creative_variants" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "set_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "angle" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "cta" TEXT,
    "cites" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "flags" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_creative_variants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competitor_ad_sources_organization_id_brand_id_idx" ON "competitor_ad_sources"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "competitor_ad_sources_next_sync_at_idx" ON "competitor_ad_sources"("next_sync_at");

-- CreateIndex
CREATE UNIQUE INDEX "competitor_ad_sources_competitor_id_platform_key" ON "competitor_ad_sources"("competitor_id", "platform");

-- CreateIndex
CREATE INDEX "competitor_ads_organization_id_brand_id_competitor_id_first_idx" ON "competitor_ads"("organization_id", "brand_id", "competitor_id", "first_seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "competitor_ads_competitor_id_platform_external_id_key" ON "competitor_ads"("competitor_id", "platform", "external_id");

-- CreateIndex
CREATE INDEX "ad_creative_sets_organization_id_brand_id_created_at_idx" ON "ad_creative_sets"("organization_id", "brand_id", "created_at");

-- CreateIndex
CREATE INDEX "ad_creative_variants_organization_id_set_id_idx" ON "ad_creative_variants"("organization_id", "set_id");

-- CreateIndex
CREATE UNIQUE INDEX "ad_creative_variants_set_id_position_key" ON "ad_creative_variants"("set_id", "position");

-- AddForeignKey
ALTER TABLE "competitor_ad_sources" ADD CONSTRAINT "competitor_ad_sources_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_ad_sources" ADD CONSTRAINT "competitor_ad_sources_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_ad_sources" ADD CONSTRAINT "competitor_ad_sources_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_ads" ADD CONSTRAINT "competitor_ads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_ads" ADD CONSTRAINT "competitor_ads_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitor_ads" ADD CONSTRAINT "competitor_ads_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_creative_sets" ADD CONSTRAINT "ad_creative_sets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_creative_sets" ADD CONSTRAINT "ad_creative_sets_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_creative_variants" ADD CONSTRAINT "ad_creative_variants_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_creative_variants" ADD CONSTRAINT "ad_creative_variants_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "ad_creative_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- RLS. Ad sources: tenant CRUD, plus SELECT for the scheduler context (ids and timing) so due
-- syncs can be dispatched.
ALTER TABLE competitor_ad_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_ad_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_ad_sources_tenant ON competitor_ad_sources FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY competitor_ad_sources_scheduler_read ON competitor_ad_sources FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
GRANT SELECT, INSERT, UPDATE, DELETE ON competitor_ad_sources TO agp_app;

ALTER TABLE competitor_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_ads FORCE ROW LEVEL SECURITY;
CREATE POLICY competitor_ads_tenant ON competitor_ads FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON competitor_ads TO agp_app;

ALTER TABLE ad_creative_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_creative_sets FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_creative_sets_tenant ON ad_creative_sets FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON ad_creative_sets TO agp_app;

ALTER TABLE ad_creative_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_creative_variants FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_creative_variants_tenant ON ad_creative_variants FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON ad_creative_variants TO agp_app;
