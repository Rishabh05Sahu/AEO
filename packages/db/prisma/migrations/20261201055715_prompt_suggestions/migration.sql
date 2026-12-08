-- CreateEnum
CREATE TYPE "PromptSuggestionStatus" AS ENUM ('pending', 'accepted', 'dismissed');

-- CreateTable
CREATE TABLE "prompt_suggestions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "job_run_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" "PromptSuggestionStatus" NOT NULL DEFAULT 'pending',
    "prompt_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompt_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prompt_suggestions_organization_id_brand_id_status_idx" ON "prompt_suggestions"("organization_id", "brand_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "prompt_suggestions_brand_id_country_text_key" ON "prompt_suggestions"("brand_id", "country", "text");

-- AddForeignKey
ALTER TABLE "prompt_suggestions" ADD CONSTRAINT "prompt_suggestions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_suggestions" ADD CONSTRAINT "prompt_suggestions_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_suggestions" ADD CONSTRAINT "prompt_suggestions_prompt_id_fkey" FOREIGN KEY ("prompt_id") REFERENCES "prompts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RLS: tenant-scoped like prompts. Suggestions are reviewed (accepted/dismissed), never
-- deleted by the app, so a dismissed suggestion is not proposed again.
ALTER TABLE prompt_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY prompt_suggestions_tenant ON prompt_suggestions
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE ON prompt_suggestions TO agp_app;
