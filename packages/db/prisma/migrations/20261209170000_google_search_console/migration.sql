-- A6/A13: Google connection per brand (Search Console now, GA4 next) and the brand's top Search
-- Console queries, used as measured search demand for tracked prompts.
CREATE TABLE "google_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "secret" TEXT,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "search_console_site" TEXT,
    "available_sites" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ok',
    "status_message" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "google_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "google_connections_brand_id_key" ON "google_connections"("brand_id");
ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "search_queries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "query" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "search_queries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "search_queries_brand_id_query_key" ON "search_queries"("brand_id", "query");
ALTER TABLE "search_queries" ADD CONSTRAINT "search_queries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "search_queries" ADD CONSTRAINT "search_queries_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "search_queries" ADD CONSTRAINT "search_queries_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "google_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE google_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY google_connections_tenant ON google_connections FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
-- The daily dispatcher lists connections (ids and organizations only) in the scheduler context.
CREATE POLICY google_connections_scheduler_read ON google_connections FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
GRANT SELECT, INSERT, UPDATE, DELETE ON google_connections TO agp_app;

ALTER TABLE search_queries ENABLE ROW LEVEL SECURITY;
ALTER TABLE search_queries FORCE ROW LEVEL SECURITY;
CREATE POLICY search_queries_tenant ON search_queries FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON search_queries TO agp_app;
