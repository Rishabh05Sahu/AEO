-- C2.2: instant follow-up email to a new website lead, written by the brand. Off by default.
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_subject" TEXT;
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_body" TEXT;
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_reply_to" TEXT;
ALTER TABLE "leads" ADD COLUMN "follow_up_sent_at" TIMESTAMP(3);
CREATE INDEX "leads_site_id_follow_up_sent_at_idx" ON "leads"("site_id", "follow_up_sent_at");
