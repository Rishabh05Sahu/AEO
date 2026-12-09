-- C2.4: WhatsApp lead alerts through the organization's own WhatsApp Business (Cloud API) number.
CREATE TABLE "whatsapp_connections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "phone_number_id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "template_name" TEXT NOT NULL,
    "template_language" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "status_message" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "whatsapp_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "whatsapp_connections_organization_id_key" ON "whatsapp_connections"("organization_id");
ALTER TABLE "whatsapp_connections" ADD CONSTRAINT "whatsapp_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE whatsapp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_connections_tenant ON whatsapp_connections FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_connections TO agp_app;

-- Each member's own WhatsApp number for lead alerts (opt-in; E.164).
ALTER TABLE "notification_preferences" ADD COLUMN "whatsapp_number" TEXT;
