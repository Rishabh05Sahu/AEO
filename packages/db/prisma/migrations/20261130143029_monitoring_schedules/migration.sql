-- CreateEnum
CREATE TYPE "monitoring_frequency" AS ENUM ('daily', 'weekly');

-- CreateTable
CREATE TABLE "monitoring_schedules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "frequency" "monitoring_frequency" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "next_run_at" TIMESTAMP(3) NOT NULL,
    "last_run_at" TIMESTAMP(3),
    "last_result" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monitoring_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monitoring_schedules_brand_id_key" ON "monitoring_schedules"("brand_id");

-- CreateIndex
CREATE INDEX "monitoring_schedules_is_enabled_next_run_at_idx" ON "monitoring_schedules"("is_enabled", "next_run_at");

-- AddForeignKey
ALTER TABLE "monitoring_schedules" ADD CONSTRAINT "monitoring_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_schedules" ADD CONSTRAINT "monitoring_schedules_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS. Tenants manage their own schedules. The scheduler context (app.scheduler = 'on')
-- may only READ schedule rows: organization id, brand id and timing, never tenant content.
-- ---------------------------------------------------------------------------
ALTER TABLE monitoring_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY monitoring_schedules_tenant ON monitoring_schedules FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY monitoring_schedules_scheduler_read ON monitoring_schedules FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');

GRANT SELECT, INSERT, UPDATE, DELETE ON monitoring_schedules TO agp_app;
