import type { Metadata } from "next";
import Link from "next/link";
import { companyDetails } from "@/modules/marketing/company";
import { LegalPage } from "@/modules/marketing/components";

export const metadata: Metadata = { title: "Terms of service" };
// Business details come from the server environment at request time (the image is built without it).
export const dynamic = "force-dynamic";

export default function TermsPage() {
  const c = companyDetails();
  const us = c.legalName ?? c.product;
  return (
    <LegalPage title="Terms of service">
      <p>
        These terms are an agreement between you (or the organization you act for) and {us}
        {c.address ? `, ${c.address}` : ""} (&quot;we&quot;) for the use of {c.product} (the &quot;service&quot;). By
        creating an account you accept them.
      </p>
      <h2>The service</h2>
      <p>
        {c.product} collects answers from AI answer engines through their official APIs, analyses them, and provides
        tools to plan, draft and publish content and to measure results. AI answers vary between runs and can differ
        from what an individual sees in a consumer app; results describe what was collected, when and how, and are not
        guarantees of rankings, traffic or revenue.
      </p>
      <h2>Accounts</h2>
      <ul>
        <li>You must give accurate details and keep your password and API keys secret.</li>
        <li>You are responsible for activity in your organization, including members you invite.</li>
        <li>You must be at least 18 and able to enter into a binding contract.</li>
      </ul>
      <h2>Acceptable use</h2>
      <ul>
        <li>No unlawful, infringing, deceptive or harmful content, and no content you lack the right to publish.</li>
        <li>No attempts to access other customers&apos; data, probe or disrupt the service, or bypass limits.</li>
        <li>No use of the service to monitor websites you are not allowed to, or in breach of third-party terms.</li>
      </ul>
      <h2>Your data</h2>
      <p>
        You keep all rights to the data and content you put into the service. You give us the permission needed to host
        and process it to provide the service, as described in our{" "}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>
        . Content you publish to your own website or store through an integration is published on your instruction and
        under your responsibility.
      </p>
      <h2>Plans, payment and cancellation</h2>
      <p>
        Paid plans are billed monthly in advance. Our order process is conducted by our online reseller Paddle.com.
        Paddle.com is the merchant of record for all our orders and handles payment, invoices and sales tax. You can
        cancel at any time from the billing page; the plan stays active until the end of the paid period. Refunds follow
        our{" "}
        <Link href="/refunds" className="underline">
          refund policy
        </Link>
        . We may change prices with at least 30 days&apos; notice; changes apply from your next billing period.
      </p>
      <h2>Third-party services</h2>
      <p>
        Features that connect to third parties (AI providers, CMS platforms, Shopify, HubSpot and others) depend on
        those services and their terms. We are not responsible for their availability or changes.
      </p>
      <h2>Availability and changes</h2>
      <p>
        We work to keep the service available and secure but do not promise uninterrupted operation. We may change or
        discontinue features; we will give notice of material changes that reduce what you pay for.
      </p>
      <h2>Liability</h2>
      <p>
        The service is provided &quot;as is&quot; to the extent the law allows. Our total liability for any claim is
        limited to the amount you paid us in the 12 months before the claim. We are not liable for indirect or
        consequential losses, such as lost profits or data, except where the law does not allow this limit.
      </p>
      <h2>Ending the agreement</h2>
      <p>
        You can stop using the service and delete your organization at any time. We may suspend or close accounts that
        breach these terms, with notice where reasonable.
      </p>
      <h2>Law</h2>
      <p>These terms are governed by the laws of {c.jurisdiction}.</p>
      <h2>Contact</h2>
      <p>
        {c.contactEmail ? `Questions about these terms: ${c.contactEmail}.` : "Contact details are not configured yet."}
      </p>
    </LegalPage>
  );
}
