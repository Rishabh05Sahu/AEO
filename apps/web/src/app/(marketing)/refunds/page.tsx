import type { Metadata } from "next";
import { companyDetails } from "@/modules/marketing/company";
import { LegalPage } from "@/modules/marketing/components";

export const metadata: Metadata = { title: "Refund policy" };
// Business details come from the server environment at request time (the image is built without it).
export const dynamic = "force-dynamic";

export default function RefundsPage() {
  const c = companyDetails();
  return (
    <LegalPage title="Refund policy">
      <p>
        Payments for {c.product} are processed by Paddle.com, our merchant of record, so refunds are issued by Paddle to
        your original payment method.
      </p>
      <h2>14-day refunds</h2>
      <p>
        If you are not satisfied, you can request a full refund within 14 days of any payment. Refunds usually reach
        your account within 5–10 business days, depending on your bank.
      </p>
      <h2>Cancelling</h2>
      <p>
        You can cancel at any time from Billing → Manage billing. Cancelling stops future renewals; your plan stays
        active until the end of the period already paid. Partial periods after the 14 days are not refunded.
      </p>
      <h2>How to request a refund</h2>
      <p>
        Reply to your Paddle receipt email, use paddle.net to find your order, or{" "}
        {c.contactEmail ? `write to ${c.contactEmail}` : "contact us (contact details are not configured yet)"} with the
        email address used for the purchase.
      </p>
    </LegalPage>
  );
}
