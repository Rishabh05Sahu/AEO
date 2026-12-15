-- A16: scheduled delivery of client report links. The link token is also kept sealed (AES-GCM,
-- per-organization context) so a scheduled email can carry the link; links created before this
-- migration have no sealed token and cannot be scheduled.
ALTER TABLE "report_links" ADD COLUMN "token_sealed" TEXT;
ALTER TABLE "report_links" ADD COLUMN "recipients" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
-- weekly | monthly; null = not scheduled.
ALTER TABLE "report_links" ADD COLUMN "frequency" TEXT;
ALTER TABLE "report_links" ADD COLUMN "next_send_at" TIMESTAMP(3);
ALTER TABLE "report_links" ADD COLUMN "last_sent_at" TIMESTAMP(3);
CREATE INDEX "report_links_next_send_at_idx" ON "report_links"("next_send_at");

-- The dispatcher lists due links (ids and organizations) without a tenant context.
CREATE POLICY report_links_scheduler_read ON report_links FOR SELECT
  USING (current_setting('app.scheduler', true) = 'on');
