-- CreateTable
CREATE TABLE "tracking_sites" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "public_key" TEXT NOT NULL,
    "allowed_hosts" TEXT[],
    "identity_salt" TEXT NOT NULL,
    "lookback_days" INTEGER NOT NULL DEFAULT 90,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracked_visitors" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "anonymous_id" TEXT NOT NULL,
    "identity_hash" TEXT,
    "identified_at" TIMESTAMP(3),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracked_visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracked_sessions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "visitor_id" UUID NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "last_event_at" TIMESTAMP(3) NOT NULL,
    "landing_path" TEXT NOT NULL,
    "referrer_host" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "channel" TEXT NOT NULL,
    "ai_engine" TEXT,
    "rules_version" TEXT NOT NULL,
    "pageviews" INTEGER NOT NULL DEFAULT 0,
    "conversions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "tracked_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_imports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "rows" INTEGER NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_contacts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "identity_hash" TEXT NOT NULL,
    "created_at_source" TIMESTAMP(3) NOT NULL,
    "stage" TEXT NOT NULL,
    "self_reported" TEXT,
    "import_id" UUID NOT NULL,

    CONSTRAINT "revenue_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_deals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "created_at_source" TIMESTAMP(3) NOT NULL,
    "closed_at" TIMESTAMP(3),
    "import_id" UUID NOT NULL,

    CONSTRAINT "revenue_deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribution_facts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "class" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "lookback_days" INTEGER NOT NULL,
    "ai_engine" TEXT,
    "session_id" UUID,
    "landing_path" TEXT,
    "evidence" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attribution_facts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tracking_sites_brand_id_key" ON "tracking_sites"("brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "tracking_sites_public_key_key" ON "tracking_sites"("public_key");

-- CreateIndex
CREATE INDEX "tracked_visitors_organization_id_site_id_identity_hash_idx" ON "tracked_visitors"("organization_id", "site_id", "identity_hash");

-- CreateIndex
CREATE UNIQUE INDEX "tracked_visitors_site_id_anonymous_id_key" ON "tracked_visitors"("site_id", "anonymous_id");

-- CreateIndex
CREATE INDEX "tracked_sessions_organization_id_site_id_started_at_idx" ON "tracked_sessions"("organization_id", "site_id", "started_at");

-- CreateIndex
CREATE INDEX "tracked_sessions_visitor_id_started_at_idx" ON "tracked_sessions"("visitor_id", "started_at");

-- CreateIndex
CREATE INDEX "crm_imports_organization_id_brand_id_created_at_idx" ON "crm_imports"("organization_id", "brand_id", "created_at");

-- CreateIndex
CREATE INDEX "revenue_contacts_organization_id_brand_id_created_at_source_idx" ON "revenue_contacts"("organization_id", "brand_id", "created_at_source");

-- CreateIndex
CREATE UNIQUE INDEX "revenue_contacts_brand_id_identity_hash_key" ON "revenue_contacts"("brand_id", "identity_hash");

-- CreateIndex
CREATE INDEX "revenue_deals_organization_id_brand_id_contact_id_idx" ON "revenue_deals"("organization_id", "brand_id", "contact_id");

-- CreateIndex
CREATE UNIQUE INDEX "revenue_deals_brand_id_external_id_key" ON "revenue_deals"("brand_id", "external_id");

-- CreateIndex
CREATE INDEX "attribution_facts_organization_id_brand_id_class_idx" ON "attribution_facts"("organization_id", "brand_id", "class");

-- CreateIndex
CREATE UNIQUE INDEX "attribution_facts_contact_id_key" ON "attribution_facts"("contact_id");

-- AddForeignKey
ALTER TABLE "tracking_sites" ADD CONSTRAINT "tracking_sites_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_sites" ADD CONSTRAINT "tracking_sites_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_visitors" ADD CONSTRAINT "tracked_visitors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_visitors" ADD CONSTRAINT "tracked_visitors_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "tracking_sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_sessions" ADD CONSTRAINT "tracked_sessions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_sessions" ADD CONSTRAINT "tracked_sessions_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "tracking_sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_sessions" ADD CONSTRAINT "tracked_sessions_visitor_id_fkey" FOREIGN KEY ("visitor_id") REFERENCES "tracked_visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_imports" ADD CONSTRAINT "crm_imports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_imports" ADD CONSTRAINT "crm_imports_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_contacts" ADD CONSTRAINT "revenue_contacts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_contacts" ADD CONSTRAINT "revenue_contacts_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_deals" ADD CONSTRAINT "revenue_deals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_deals" ADD CONSTRAINT "revenue_deals_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_deals" ADD CONSTRAINT "revenue_deals_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "revenue_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribution_facts" ADD CONSTRAINT "attribution_facts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribution_facts" ADD CONSTRAINT "attribution_facts_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribution_facts" ADD CONSTRAINT "attribution_facts_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "revenue_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security: every table is tenant-scoped (ADR 0005).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tracking_sites', 'tracked_visitors', 'tracked_sessions', 'crm_imports',
                           'revenue_contacts', 'revenue_deals', 'attribution_facts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (organization_id = app_current_org_id()) '
                   'WITH CHECK (organization_id = app_current_org_id())', t || '_tenant', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO agp_app', t);
  END LOOP;
END $$;

-- The public collect endpoint arrives with only a site key. In the app.tracking_key context it may
-- read that one site (to learn its organization and allowed hosts), and nothing else; all writes
-- then happen in that organization's tenant context.
CREATE POLICY tracking_sites_by_key ON tracking_sites FOR SELECT
  USING (
    coalesce(current_setting('app.tracking_key', true), '') <> ''
    AND public_key = current_setting('app.tracking_key', true)
  );
