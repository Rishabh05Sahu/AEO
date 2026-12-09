-- A12: Slack-formatted webhook endpoints (Slack incoming webhooks); existing endpoints keep the signed JSON format.
ALTER TABLE "webhook_endpoints" ADD COLUMN "format" TEXT NOT NULL DEFAULT 'statwide';
