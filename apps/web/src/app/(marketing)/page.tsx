import { listMyOrganizations } from "@statwide/domain/organizations";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FeatureGrid, HowItWorks } from "@/modules/marketing/landing/features";
import { Hero } from "@/modules/marketing/landing/hero";
import { FaqSection, FinalCta, RevenueSection, TrustSection } from "@/modules/marketing/landing/sections";
import { getSessionUser } from "@/server/session";

export const metadata: Metadata = {
  title: { absolute: "Statwide: see and grow how AI assistants recommend your brand" },
  description:
    "Track how ChatGPT, Gemini and other AI assistants answer your buyers' questions, find why competitors are recommended instead of you, fix it, and measure the revenue.",
};

/** Signed-in visitors go to their workspace; everyone else sees the product page. */
export default async function HomePage() {
  const user = await getSessionUser();
  if (user) {
    const [first] = await listMyOrganizations(user.id);
    redirect(first ? `/o/${first.slug}` : "/onboarding");
  }
  return (
    <>
      <Hero />
      <HowItWorks />
      <FeatureGrid />
      <RevenueSection />
      <TrustSection />
      <FaqSection />
      <FinalCta />
    </>
  );
}
