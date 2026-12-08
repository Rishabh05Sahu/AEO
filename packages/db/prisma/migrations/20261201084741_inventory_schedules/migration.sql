-- CreateTable
CREATE TABLE "inventory_schedules" (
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

    CONSTRAINT "inventory_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_schedules_brand_id_key" ON "inventory_schedules"("brand_id");

-- CreateIndex
CREATE INDEX "inventory_schedules_is_enabled_next_run_at_idx" ON "inventory_schedules"("is_enabled", "next_run_at");

-- AddForeignKey
ALTER TABLE "inventory_schedules" ADD CONSTRAINT "inventory_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_schedules" ADD CONSTRAINT "inventory_schedules_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS: same shape as monitoring_schedules. Tenants manage their own rows; the scheduler
-- context may only READ them (organization id, brand id and timing, no content).
-- ---------------------------------------------------------------------------
ALTER TABLE inventory_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY inventory_schedules_tenant ON inventory_schedules FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY inventory_schedules_scheduler_read ON inventory_schedules FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');

GRANT SELECT, INSERT, UPDATE ON inventory_schedules TO agp_app;
