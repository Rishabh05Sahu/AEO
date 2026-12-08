-- CreateTable
CREATE TABLE "feature_embeddings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_groups" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "competitors" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_group_members" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "competitor_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "line" INTEGER NOT NULL,

    CONSTRAINT "feature_group_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feature_embeddings_organization_id_model_key_key" ON "feature_embeddings"("organization_id", "model", "key");

-- CreateIndex
CREATE INDEX "feature_groups_organization_id_brand_id_idx" ON "feature_groups"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "feature_group_members_group_id_idx" ON "feature_group_members"("group_id");

-- CreateIndex
CREATE INDEX "feature_group_members_organization_id_idx" ON "feature_group_members"("organization_id");

-- AddForeignKey
ALTER TABLE "feature_embeddings" ADD CONSTRAINT "feature_embeddings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_groups" ADD CONSTRAINT "feature_groups_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_group_members" ADD CONSTRAINT "feature_group_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_group_members" ADD CONSTRAINT "feature_group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "feature_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Embeddings are a cache; groups and members are recomputed per run (full CRUD).
-- ---------------------------------------------------------------------------
ALTER TABLE feature_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_embeddings FORCE ROW LEVEL SECURITY;
CREATE POLICY feature_embeddings_tenant ON feature_embeddings FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON feature_embeddings TO agp_app;

ALTER TABLE feature_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_groups FORCE ROW LEVEL SECURITY;
CREATE POLICY feature_groups_tenant ON feature_groups FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON feature_groups TO agp_app;

ALTER TABLE feature_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_group_members FORCE ROW LEVEL SECURITY;
CREATE POLICY feature_group_members_tenant ON feature_group_members FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON feature_group_members TO agp_app;
