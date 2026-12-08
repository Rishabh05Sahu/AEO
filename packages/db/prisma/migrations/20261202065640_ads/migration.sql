-- CreateTable
CREATE TABLE "ad_accounts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'csv',
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_imports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "rows" INTEGER NOT NULL,
    "period_start" DATE,
    "period_end" DATE,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_campaign_days" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "campaign" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "impressions" INTEGER NOT NULL,
    "clicks" INTEGER NOT NULL,
    "cost_micros" BIGINT NOT NULL,
    "conversions" DECIMAL(14,2) NOT NULL,
    "conversion_value" DECIMAL(14,2),

    CONSTRAINT "ad_campaign_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_change_requests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "campaign" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "current_value_micros" BIGINT NOT NULL,
    "proposed_value_micros" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requested_by_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "executed_at" TIMESTAMP(3),
    "result" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ad_accounts_organization_id_brand_id_idx" ON "ad_accounts"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "ad_campaign_days_organization_id_account_id_day_idx" ON "ad_campaign_days"("organization_id", "account_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "ad_campaign_days_account_id_campaign_day_key" ON "ad_campaign_days"("account_id", "campaign", "day");

-- CreateIndex
CREATE INDEX "ad_change_requests_organization_id_account_id_created_at_idx" ON "ad_change_requests"("organization_id", "account_id", "created_at");

-- AddForeignKey
ALTER TABLE "ad_accounts" ADD CONSTRAINT "ad_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_accounts" ADD CONSTRAINT "ad_accounts_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_imports" ADD CONSTRAINT "ad_imports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_imports" ADD CONSTRAINT "ad_imports_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaign_days" ADD CONSTRAINT "ad_campaign_days_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaign_days" ADD CONSTRAINT "ad_campaign_days_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaign_days" ADD CONSTRAINT "ad_campaign_days_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "ad_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_change_requests" ADD CONSTRAINT "ad_change_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_change_requests" ADD CONSTRAINT "ad_change_requests_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ad_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE ad_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_accounts_tenant ON ad_accounts FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ad_accounts TO agp_app;

ALTER TABLE ad_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_imports FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_imports_tenant ON ad_imports FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ad_imports TO agp_app;

ALTER TABLE ad_campaign_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_campaign_days FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_campaign_days_tenant ON ad_campaign_days FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ad_campaign_days TO agp_app;

ALTER TABLE ad_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_change_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY ad_change_requests_tenant ON ad_change_requests FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ad_change_requests TO agp_app;
