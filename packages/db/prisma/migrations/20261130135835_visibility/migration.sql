-- CreateEnum
CREATE TYPE "collection_method" AS ENUM ('api_model', 'api_search_grounded', 'licensed_panel', 'customer_supplied', 'browser_capture', 'fixture');

-- CreateEnum
CREATE TYPE "prompt_run_status" AS ENUM ('queued', 'running', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "citation_owner" AS ENUM ('brand', 'competitor', 'other');

-- AlterTable
ALTER TABLE "brands" ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "prompts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prompts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prompt_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "prompt_id" UUID NOT NULL,
    "engine" TEXT NOT NULL,
    "status" "prompt_run_status" NOT NULL DEFAULT 'queued',
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "prompt_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "prompt_run_id" UUID NOT NULL,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "collection_method" "collection_method" NOT NULL,
    "country" TEXT NOT NULL,
    "answer_text" TEXT NOT NULL,
    "search_queries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "provider_response_id" TEXT,
    "raw_storage_key" TEXT NOT NULL,
    "collected_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "answer_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brand_mentions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "competitor_id" UUID,
    "entity_name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "first_offset" INTEGER NOT NULL,
    "occurrences" INTEGER NOT NULL,
    "matched_text" TEXT NOT NULL,

    CONSTRAINT "brand_mentions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "title" TEXT,
    "inline" BOOLEAN NOT NULL,
    "position" INTEGER NOT NULL,
    "owner" "citation_owner" NOT NULL,
    "competitor_id" UUID,

    CONSTRAINT "citations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "meter" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "provider" TEXT,
    "model" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "tool_calls" INTEGER,
    "job_run_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entitlements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "limit_value" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitors" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prompts_organization_id_idx" ON "prompts"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "prompts_brand_id_text_country_key" ON "prompts"("brand_id", "text", "country");

-- CreateIndex
CREATE INDEX "prompt_runs_organization_id_created_at_idx" ON "prompt_runs"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "prompt_runs_prompt_id_created_at_idx" ON "prompt_runs"("prompt_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "answer_snapshots_prompt_run_id_key" ON "answer_snapshots"("prompt_run_id");

-- CreateIndex
CREATE INDEX "answer_snapshots_brand_id_collected_at_idx" ON "answer_snapshots"("brand_id", "collected_at" DESC);

-- CreateIndex
CREATE INDEX "answer_snapshots_organization_id_idx" ON "answer_snapshots"("organization_id");

-- CreateIndex
CREATE INDEX "brand_mentions_snapshot_id_idx" ON "brand_mentions"("snapshot_id");

-- CreateIndex
CREATE INDEX "brand_mentions_organization_id_idx" ON "brand_mentions"("organization_id");

-- CreateIndex
CREATE INDEX "citations_snapshot_id_idx" ON "citations"("snapshot_id");

-- CreateIndex
CREATE INDEX "citations_organization_id_domain_idx" ON "citations"("organization_id", "domain");

-- CreateIndex
CREATE INDEX "usage_events_organization_id_meter_created_at_idx" ON "usage_events"("organization_id", "meter", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "entitlements_organization_id_key_key" ON "entitlements"("organization_id", "key");

-- CreateIndex
CREATE INDEX "competitors_organization_id_idx" ON "competitors"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "competitors_brand_id_name_key" ON "competitors"("brand_id", "name");

-- AddForeignKey
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_runs" ADD CONSTRAINT "prompt_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_runs" ADD CONSTRAINT "prompt_runs_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prompt_runs" ADD CONSTRAINT "prompt_runs_prompt_id_fkey" FOREIGN KEY ("prompt_id") REFERENCES "prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_snapshots" ADD CONSTRAINT "answer_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_snapshots" ADD CONSTRAINT "answer_snapshots_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_snapshots" ADD CONSTRAINT "answer_snapshots_prompt_run_id_fkey" FOREIGN KEY ("prompt_run_id") REFERENCES "prompt_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_mentions" ADD CONSTRAINT "brand_mentions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_mentions" ADD CONSTRAINT "brand_mentions_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_mentions" ADD CONSTRAINT "brand_mentions_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citations" ADD CONSTRAINT "citations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citations" ADD CONSTRAINT "citations_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citations" ADD CONSTRAINT "citations_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Row-Level Security and runtime grants (docs/database/tenant-isolation.md §6).
-- ---------------------------------------------------------------------------
ALTER TABLE competitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitors FORCE ROW LEVEL SECURITY;
CREATE POLICY competitors_tenant ON competitors FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompts FORCE ROW LEVEL SECURITY;
CREATE POLICY prompts_tenant ON prompts FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE prompt_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY prompt_runs_tenant ON prompt_runs FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE answer_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_snapshots FORCE ROW LEVEL SECURITY;
CREATE POLICY answer_snapshots_tenant ON answer_snapshots FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE brand_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_mentions FORCE ROW LEVEL SECURITY;
CREATE POLICY brand_mentions_tenant ON brand_mentions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE citations ENABLE ROW LEVEL SECURITY;
ALTER TABLE citations FORCE ROW LEVEL SECURITY;
CREATE POLICY citations_tenant ON citations FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;
CREATE POLICY usage_events_tenant ON usage_events FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE entitlements FORCE ROW LEVEL SECURITY;
CREATE POLICY entitlements_tenant ON entitlements FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE, DELETE
  ON competitors, prompts, prompt_runs, answer_snapshots, brand_mentions, citations TO agp_app;
-- Usage is append-only for the application; entitlements are set by operators, never by the app.
GRANT SELECT, INSERT ON usage_events TO agp_app;
GRANT SELECT ON entitlements TO agp_app;
