-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "source_id" UUID,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_organization_id_user_id_created_at_idx" ON "notifications"("organization_id", "user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_source_id_key" ON "notifications"("user_id", "source_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS. The worker inserts notifications for members inside the tenant context. Reading and
-- marking them read additionally requires the recipient context (app.user_id = user_id), so
-- members cannot see or change each other's notifications even if a query forgets the filter.
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY notifications_insert ON notifications FOR INSERT
  WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY notifications_recipient_read ON notifications FOR SELECT
  USING (organization_id = app_current_org_id() AND user_id = app_current_user_id());
CREATE POLICY notifications_recipient_update ON notifications FOR UPDATE
  USING (organization_id = app_current_org_id() AND user_id = app_current_user_id())
  WITH CHECK (organization_id = app_current_org_id() AND user_id = app_current_user_id());

GRANT SELECT, INSERT, UPDATE ON notifications TO agp_app;
