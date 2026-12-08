-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "disabled_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "muted_brand_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_organization_id_user_id_key" ON "notification_preferences"("organization_id", "user_id");

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS. The worker reads every member's preferences in the tenant context to decide whom to
-- notify (preferences hold no customer data). Creating or changing preferences requires the
-- recipient context, so members can only edit their own.
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY notification_preferences_tenant_read ON notification_preferences FOR SELECT
  USING (organization_id = app_current_org_id());
CREATE POLICY notification_preferences_owner_insert ON notification_preferences FOR INSERT
  WITH CHECK (organization_id = app_current_org_id() AND user_id = app_current_user_id());
CREATE POLICY notification_preferences_owner_update ON notification_preferences FOR UPDATE
  USING (organization_id = app_current_org_id() AND user_id = app_current_user_id())
  WITH CHECK (organization_id = app_current_org_id() AND user_id = app_current_user_id());

GRANT SELECT, INSERT, UPDATE ON notification_preferences TO agp_app;
