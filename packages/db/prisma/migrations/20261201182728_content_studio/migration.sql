-- CreateEnum
CREATE TYPE "content_type" AS ENUM ('article', 'faq', 'comparison', 'landing');

-- CreateEnum
CREATE TYPE "content_status" AS ENUM ('draft', 'in_review', 'approved');

-- CreateEnum
CREATE TYPE "content_origin" AS ENUM ('generated', 'edited', 'restored');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('pending', 'approved', 'changes_requested', 'cancelled');

-- CreateEnum
CREATE TYPE "publish_mode" AS ENUM ('draft', 'publish', 'schedule');

-- CreateTable
CREATE TABLE "content_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "competitor_id" UUID,
    "type" "content_type" NOT NULL,
    "title" TEXT NOT NULL,
    "status" "content_status" NOT NULL DEFAULT 'draft',
    "brief" JSONB NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "approved_version_id" UUID,
    "generation_status" TEXT,
    "generation_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_versions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "meta_description" TEXT NOT NULL DEFAULT '',
    "origin" "content_origin" NOT NULL,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "score" JSONB NOT NULL,
    "engine" TEXT,
    "model" TEXT,
    "writer_version" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_reviews" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "status" "review_status" NOT NULL DEFAULT 'pending',
    "requested_by_id" UUID,
    "decided_by_id" UUID,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "content_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'wordpress',
    "site_url" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "secret" TEXT,
    "status" TEXT NOT NULL DEFAULT 'unverified',
    "status_message" TEXT,
    "verified_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cms_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_publications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "mode" "publish_mode" NOT NULL,
    "scheduled_for" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'queued',
    "remote_post_id" INTEGER,
    "remote_url" TEXT,
    "remote_status" TEXT,
    "action" TEXT,
    "error_message" TEXT,
    "requested_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "content_publications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_documents_organization_id_brand_id_updated_at_idx" ON "content_documents"("organization_id", "brand_id", "updated_at");

-- CreateIndex
CREATE INDEX "content_versions_organization_id_idx" ON "content_versions"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_versions_document_id_number_key" ON "content_versions"("document_id", "number");

-- CreateIndex
CREATE INDEX "content_reviews_organization_id_document_id_created_at_idx" ON "content_reviews"("organization_id", "document_id", "created_at");

-- CreateIndex
CREATE INDEX "cms_connections_organization_id_brand_id_idx" ON "cms_connections"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "content_publications_organization_id_document_id_created_at_idx" ON "content_publications"("organization_id", "document_id", "created_at");

-- CreateIndex
CREATE INDEX "content_publications_connection_id_document_id_idx" ON "content_publications"("connection_id", "document_id");

-- AddForeignKey
ALTER TABLE "content_documents" ADD CONSTRAINT "content_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_documents" ADD CONSTRAINT "content_documents_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_documents" ADD CONSTRAINT "content_documents_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "content_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "content_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cms_connections" ADD CONSTRAINT "cms_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cms_connections" ADD CONSTRAINT "cms_connections_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_publications" ADD CONSTRAINT "content_publications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_publications" ADD CONSTRAINT "content_publications_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "content_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_publications" ADD CONSTRAINT "content_publications_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_publications" ADD CONSTRAINT "content_publications_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "cms_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-level security: every table is tenant-scoped.
ALTER TABLE content_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY content_documents_tenant ON content_documents FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON content_documents TO agp_app;

-- Versions are immutable (deleted only with their document).
ALTER TABLE content_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY content_versions_tenant ON content_versions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, DELETE ON content_versions TO agp_app;

ALTER TABLE content_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY content_reviews_tenant ON content_reviews FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON content_reviews TO agp_app;

-- Connections are disconnected (secret cleared), not deleted, so publication history survives.
ALTER TABLE cms_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY cms_connections_tenant ON cms_connections FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON cms_connections TO agp_app;

ALTER TABLE content_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_publications FORCE ROW LEVEL SECURITY;
CREATE POLICY content_publications_tenant ON content_publications FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON content_publications TO agp_app;
