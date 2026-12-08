-- CreateEnum
CREATE TYPE "topic_name_source" AS ENUM ('auto', 'user');

-- AlterTable
ALTER TABLE "prompts" ADD COLUMN     "topic_id" UUID,
ADD COLUMN     "topic_pinned" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "prompt_topics" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_source" "topic_name_source" NOT NULL DEFAULT 'auto',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prompt_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prompt_embeddings" (
    "prompt_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL,
    "text_hash" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompt_embeddings_pkey" PRIMARY KEY ("prompt_id")
);

-- CreateIndex
CREATE INDEX "prompt_topics_organization_id_brand_id_idx" ON "prompt_topics"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "prompt_embeddings_organization_id_idx" ON "prompt_embeddings"("organization_id");

-- CreateIndex
CREATE INDEX "prompts_topic_id_idx" ON "prompts"("topic_id");

-- AddForeignKey
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "prompt_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_topics" ADD CONSTRAINT "prompt_topics_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_topics" ADD CONSTRAINT "prompt_topics_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_embeddings" ADD CONSTRAINT "prompt_embeddings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_embeddings" ADD CONSTRAINT "prompt_embeddings_prompt_id_fkey" FOREIGN KEY ("prompt_id") REFERENCES "prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Topics and cached embeddings belong to one organization.
-- Topics can be deleted (merged or emptied); embeddings are replaced when a prompt's text changes.
-- ---------------------------------------------------------------------------
ALTER TABLE prompt_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_topics FORCE ROW LEVEL SECURITY;
CREATE POLICY prompt_topics_tenant ON prompt_topics FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON prompt_topics TO agp_app;

ALTER TABLE prompt_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_embeddings FORCE ROW LEVEL SECURITY;
CREATE POLICY prompt_embeddings_tenant ON prompt_embeddings FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON prompt_embeddings TO agp_app;
