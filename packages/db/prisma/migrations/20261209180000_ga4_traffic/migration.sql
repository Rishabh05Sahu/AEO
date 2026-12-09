-- A13: GA4 import on the brand's Google connection: the chosen property and daily sessions and key
-- events by source and medium, classified with the same channel rules as tracked visits.
ALTER TABLE "google_connections" ADD COLUMN "ga4_property" TEXT;
ALTER TABLE "google_connections" ADD COLUMN "ga4_properties" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "google_connections" ADD COLUMN "ga4_synced_at" TIMESTAMP(3);

CREATE TABLE "ga4_traffic" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "medium" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "ai_engine" TEXT,
    "sessions" INTEGER NOT NULL,
    "key_events" DOUBLE PRECISION NOT NULL,
    "rules_version" TEXT NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ga4_traffic_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ga4_traffic_brand_id_date_source_medium_key" ON "ga4_traffic"("brand_id", "date", "source", "medium");
ALTER TABLE "ga4_traffic" ADD CONSTRAINT "ga4_traffic_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ga4_traffic" ADD CONSTRAINT "ga4_traffic_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ga4_traffic" ADD CONSTRAINT "ga4_traffic_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "google_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE ga4_traffic ENABLE ROW LEVEL SECURITY;
ALTER TABLE ga4_traffic FORCE ROW LEVEL SECURITY;
CREATE POLICY ga4_traffic_tenant ON ga4_traffic FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ga4_traffic TO agp_app;
