import type { VisibilityOverview } from "@statwide/domain/visibility";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { EngineTable } from "./engine-table";
import { EntityTable } from "./entity-table";
import { MarketTable } from "./market-table";
import { MetricCards } from "./metric-cards";
import { PromptTable } from "./prompt-table";
import { TopDomains } from "./top-domains";
import { TopicTable } from "./topic-table";
import { TrendChart } from "./trend-chart";

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Everything computed from collected answers in the window. */
export function VisibilityResults({ overview }: { overview: VisibilityOverview }) {
  return (
    <>
      <MetricCards overview={overview} />
      <Section title="Brand mention rate by day" description="Share of each day's answers that mention your brand.">
        <TrendChart daily={overview.daily} />
      </Section>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Section title="You vs competitors" description="How often each brand appears in AI answers to your prompts.">
          <EntityTable entities={overview.entities} />
        </Section>
        <Section title="Most cited sources" description="Websites the answers relied on.">
          <TopDomains domains={overview.topDomains} />
        </Section>
      </div>
      <Section
        title="By answer engine"
        description="Engines collect answers differently: compare rows with the same collection method."
      >
        <EngineTable engines={overview.engines} />
      </Section>
      {overview.markets.length > 1 ? (
        <Section
          title="By market"
          description="Each country and language separately: buyers in each market see different answers."
        >
          <MarketTable markets={overview.markets} />
        </Section>
      ) : null}
      {overview.topics.length > 0 ? (
        <Section
          title="Visibility by topic"
          description="Weakest topics first, from prompts grouped on the Prompts tab."
        >
          <TopicTable topics={overview.topics} />
        </Section>
      ) : null}
      <Section title="Visibility by prompt" description="Weakest prompts first: the buyer questions you are losing.">
        <PromptTable prompts={overview.prompts} />
      </Section>
    </>
  );
}
