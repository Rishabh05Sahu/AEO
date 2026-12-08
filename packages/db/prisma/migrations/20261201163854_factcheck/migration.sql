-- CreateEnum
CREATE TYPE "claim_type" AS ENUM ('pricing', 'feature', 'integration', 'certification', 'performance', 'company', 'comparison', 'other');

-- CreateEnum
CREATE TYPE "issue_status" AS ENUM ('open', 'resolved', 'dismissed');

-- CreateTable
CREATE TABLE "brand_claims" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "type" "claim_type" NOT NULL,
    "text" TEXT NOT NULL,
    "source_url" TEXT,
    "verified_at" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brand_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_checks" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "findings" INTEGER NOT NULL DEFAULT 0,
    "dropped" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "engine" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "checker_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_findings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "verdict" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fact_issues" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "excerpt_key" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" "issue_status" NOT NULL DEFAULT 'open',
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "first_snapshot_id" UUID NOT NULL,
    "last_snapshot_id" UUID NOT NULL,
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "fact_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "brand_claims_organization_id_brand_id_idx" ON "brand_claims"("organization_id", "brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_checks_snapshot_id_key" ON "claim_checks"("snapshot_id");

-- CreateIndex
CREATE INDEX "claim_checks_organization_id_brand_id_idx" ON "claim_checks"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "claim_findings_organization_id_brand_id_claim_id_idx" ON "claim_findings"("organization_id", "brand_id", "claim_id");

-- CreateIndex
CREATE INDEX "fact_issues_organization_id_brand_id_status_idx" ON "fact_issues"("organization_id", "brand_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "fact_issues_brand_id_claim_id_excerpt_key_key" ON "fact_issues"("brand_id", "claim_id", "excerpt_key");

-- AddForeignKey
ALTER TABLE "brand_claims" ADD CONSTRAINT "brand_claims_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_claims" ADD CONSTRAINT "brand_claims_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_checks" ADD CONSTRAINT "claim_checks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_checks" ADD CONSTRAINT "claim_checks_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "answer_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_findings" ADD CONSTRAINT "claim_findings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_findings" ADD CONSTRAINT "claim_findings_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "brand_claims"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_issues" ADD CONSTRAINT "fact_issues_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fact_issues" ADD CONSTRAINT "fact_issues_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "brand_claims"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Claims: tenant CRUD (retired rather than deleted once checked). Checks: read/insert/update
-- (a failed check can be retried). Findings are evidence (insert only). Issues: read/insert/update
-- (occurrences and decisions change; issues are never deleted).
-- ---------------------------------------------------------------------------
ALTER TABLE brand_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_claims FORCE ROW LEVEL SECURITY;
CREATE POLICY brand_claims_tenant ON brand_claims FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON brand_claims TO agp_app;

ALTER TABLE claim_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_checks FORCE ROW LEVEL SECURITY;
CREATE POLICY claim_checks_tenant ON claim_checks FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON claim_checks TO agp_app;

ALTER TABLE claim_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_findings FORCE ROW LEVEL SECURITY;
CREATE POLICY claim_findings_tenant ON claim_findings FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT ON claim_findings TO agp_app;

ALTER TABLE fact_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_issues FORCE ROW LEVEL SECURITY;
CREATE POLICY fact_issues_tenant ON fact_issues FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE ON fact_issues TO agp_app;
