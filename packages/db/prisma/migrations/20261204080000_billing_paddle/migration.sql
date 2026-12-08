-- Billing moves from Stripe (invite-only in India) to Paddle (merchant of record). No billing data
-- existed, but the change is written as renames so the tables keep their RLS policies and grants.
ALTER TABLE "billing_accounts" RENAME COLUMN "stripe_customer_id" TO "customer_id";
ALTER TABLE "billing_accounts" RENAME COLUMN "stripe_subscription_id" TO "subscription_id";
ALTER TABLE "billing_accounts" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'paddle';
ALTER INDEX "billing_accounts_stripe_customer_id_key" RENAME TO "billing_accounts_customer_id_key";

ALTER TABLE "stripe_events" RENAME TO "billing_events";
ALTER TABLE "billing_events" RENAME CONSTRAINT "stripe_events_pkey" TO "billing_events_pkey";
ALTER TABLE "billing_events" RENAME CONSTRAINT "stripe_events_organization_id_fkey" TO "billing_events_organization_id_fkey";
ALTER INDEX "stripe_events_organization_id_idx" RENAME TO "billing_events_organization_id_idx";
ALTER POLICY "stripe_events_tenant" ON "billing_events" RENAME TO "billing_events_tenant";
