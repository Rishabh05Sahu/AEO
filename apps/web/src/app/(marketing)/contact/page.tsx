import type { Metadata } from "next";
import { companyDetails } from "@/modules/marketing/company";
import { LegalPage } from "@/modules/marketing/components";

export const metadata: Metadata = { title: "Contact" };
// Business details come from the server environment at request time (the image is built without it).
export const dynamic = "force-dynamic";

export default function ContactPage() {
  const c = companyDetails();
  return (
    <LegalPage title="Contact">
      <p>
        {c.contactEmail ? (
          <>
            Email us at{" "}
            <a href={`mailto:${c.contactEmail}`} className="underline">
              {c.contactEmail}
            </a>{" "}
            for support, sales, Enterprise plans, privacy requests or billing questions. We reply within two business
            days.
          </>
        ) : (
          "Contact details are not configured yet."
        )}
      </p>
      {c.legalName || c.address ? (
        <p>
          {c.legalName}
          {c.legalName && c.address ? <br /> : null}
          {c.address}
        </p>
      ) : null}
      <p>For order and payment questions you can also contact Paddle, our merchant of record, at paddle.net.</p>
    </LegalPage>
  );
}
