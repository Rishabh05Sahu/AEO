import { ensurePaddlePrices, paddleConfig } from "@acknowleg/domain/billing";
import { cmsHttp } from "@acknowleg/domain/content";

/**
 * One-time setup: creates the paid plans' products and monthly USD prices in the Paddle account
 * from PADDLE_API_KEY (sandbox or live). Plans that already have a price are left alone.
 * Run: pnpm --filter @acknowleg/workers paddle:setup
 */
const config = paddleConfig();
if (!config) {
  process.stderr.write("PADDLE_API_KEY is not set in .env\n");
  process.exit(1);
}
const mode = config.sandbox ? "sandbox" : "LIVE";
const results = await ensurePaddlePrices(cmsHttp(), config);
for (const r of results) {
  const outcome = r.created ? "(created)" : "(already existed)";
  process.stdout.write(`${mode} ${r.plan}: ${r.priceId} ${outcome}\n`);
}
