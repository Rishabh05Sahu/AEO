-- A Paddle customer is unique per email: an owner of several organizations has one customer.
DROP INDEX "billing_accounts_customer_id_key";
CREATE INDEX "billing_accounts_customer_id_idx" ON "billing_accounts"("customer_id");
