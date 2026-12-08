import type { ReactNode } from "react";
import { MarketingFooter, MarketingHeader } from "@/modules/marketing/components";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <MarketingHeader />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}
