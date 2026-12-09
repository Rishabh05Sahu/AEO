-- C2.4: lead routing. New website leads go round-robin to chosen members; each lead has an owner.
ALTER TABLE "tracking_sites" ADD COLUMN "routing_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tracking_sites" ADD COLUMN "routing_user_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
ALTER TABLE "tracking_sites" ADD COLUMN "routing_cursor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "leads" ADD COLUMN "assigned_user_id" UUID;
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "leads_organization_id_assigned_user_id_idx" ON "leads"("organization_id", "assigned_user_id");
