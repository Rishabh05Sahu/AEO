-- CreateTable
CREATE TABLE "skills" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "current_version_id" UUID,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill_versions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skill_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "template" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_columns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "instruction" TEXT,
    "input_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "skill_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_columns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_rows" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "values" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_cells" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "row_id" UUID NOT NULL,
    "column_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "value" TEXT,
    "error_message" TEXT,
    "input_hash" TEXT NOT NULL,
    "skill_version_id" UUID,
    "engine" TEXT,
    "model" TEXT,
    "writer_version" TEXT,
    "run_id" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sheet_cells_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sheet_id" UUID NOT NULL,
    "column_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "total" INTEGER NOT NULL,
    "done" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "halt_reason" TEXT,
    "requested_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "sheet_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "skills_organization_id_idx" ON "skills"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "skill_versions_skill_id_number_key" ON "skill_versions"("skill_id", "number");

-- CreateIndex
CREATE INDEX "sheets_organization_id_brand_id_idx" ON "sheets"("organization_id", "brand_id");

-- CreateIndex
CREATE UNIQUE INDEX "sheet_columns_sheet_id_key_key" ON "sheet_columns"("sheet_id", "key");

-- CreateIndex
CREATE INDEX "sheet_rows_organization_id_sheet_id_position_idx" ON "sheet_rows"("organization_id", "sheet_id", "position");

-- CreateIndex
CREATE INDEX "sheet_cells_organization_id_column_id_status_idx" ON "sheet_cells"("organization_id", "column_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sheet_cells_row_id_column_id_key" ON "sheet_cells"("row_id", "column_id");

-- CreateIndex
CREATE INDEX "sheet_runs_organization_id_sheet_id_created_at_idx" ON "sheet_runs"("organization_id", "sheet_id", "created_at");

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_versions" ADD CONSTRAINT "skill_versions_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheets" ADD CONSTRAINT "sheets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheets" ADD CONSTRAINT "sheets_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_columns" ADD CONSTRAINT "sheet_columns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_columns" ADD CONSTRAINT "sheet_columns_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_rows" ADD CONSTRAINT "sheet_rows_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_rows" ADD CONSTRAINT "sheet_rows_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_cells" ADD CONSTRAINT "sheet_cells_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_cells" ADD CONSTRAINT "sheet_cells_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "sheet_rows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_cells" ADD CONSTRAINT "sheet_cells_column_id_fkey" FOREIGN KEY ("column_id") REFERENCES "sheet_columns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_runs" ADD CONSTRAINT "sheet_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_runs" ADD CONSTRAINT "sheet_runs_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE skills FORCE ROW LEVEL SECURITY;
CREATE POLICY skills_tenant ON skills FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON skills TO agp_app;

ALTER TABLE skill_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE skill_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY skill_versions_tenant ON skill_versions FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, DELETE ON skill_versions TO agp_app;

ALTER TABLE sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE sheets FORCE ROW LEVEL SECURITY;
CREATE POLICY sheets_tenant ON sheets FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sheets TO agp_app;

ALTER TABLE sheet_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sheet_columns FORCE ROW LEVEL SECURITY;
CREATE POLICY sheet_columns_tenant ON sheet_columns FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sheet_columns TO agp_app;

ALTER TABLE sheet_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE sheet_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY sheet_rows_tenant ON sheet_rows FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sheet_rows TO agp_app;

ALTER TABLE sheet_cells ENABLE ROW LEVEL SECURITY;
ALTER TABLE sheet_cells FORCE ROW LEVEL SECURITY;
CREATE POLICY sheet_cells_tenant ON sheet_cells FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sheet_cells TO agp_app;

ALTER TABLE sheet_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sheet_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY sheet_runs_tenant ON sheet_runs FOR ALL
  USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON sheet_runs TO agp_app;
