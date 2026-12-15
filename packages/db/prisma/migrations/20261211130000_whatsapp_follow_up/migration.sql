-- C2.2 on WhatsApp: the brand's instant follow-up as an approved WhatsApp template, sent only to
-- leads who ticked a WhatsApp opt-in on the form (WhatsApp Business policy).
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_whatsapp_template" TEXT;
ALTER TABLE "tracking_sites" ADD COLUMN "follow_up_whatsapp_language" TEXT;
ALTER TABLE "leads" ADD COLUMN "whatsapp_opt_in" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "leads" ADD COLUMN "whatsapp_follow_up_at" TIMESTAMP(3);
