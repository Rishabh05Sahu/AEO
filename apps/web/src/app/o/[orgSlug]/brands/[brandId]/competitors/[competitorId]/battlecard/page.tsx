import { getBattlecard } from "@acknowleg/domain/competitors";
import { can } from "@acknowleg/tenancy";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand, orNotFound } from "@/modules/brands/load-brand";
import { BattlecardView } from "@/modules/competitors/components/battlecard-view";
import { generateBattlecardAction } from "@/modules/competitors/watch-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Battlecard" };

export default async function BattlecardPage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/competitors/[competitorId]/battlecard">) {
  const { orgSlug, brandId, competitorId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await orNotFound(() => getBattlecard(ctx, brand.id, competitorId));
  const running = data.latestRun?.status === "queued" || data.latestRun?.status === "running";
  const card = data.card;

  return (
    <div className="space-y-6">
      <Link
        href={`/o/${orgSlug}/brands/${brand.id}/competitors` as Route}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> Back to competitors
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Battlecard: {data.competitor.name}</h2>
          <p className="text-sm text-muted-foreground">
            AI-written from the cited evidence only. Every bullet cites facts below; bullets with unsupported numbers or
            no valid citation are removed.
          </p>
          {card && card.status !== "failed" ? (
            <div className="flex flex-wrap gap-2 pt-1 text-xs">
              <Badge variant="outline">Generated {formatDateTime(card.createdAt)}</Badge>
              <Badge variant="outline">
                {card.engine} · {card.model} · {card.writerVersion}
              </Badge>
            </div>
          ) : null}
        </div>
        {can(ctx, "brand:write") && data.available ? (
          <ActionButton
            action={generateBattlecardAction.bind(null, orgSlug, brand.id, data.competitor.id)}
            disabled={running}
          >
            {card ? "Regenerate" : "Generate battlecard"}
          </ActionButton>
        ) : null}
      </div>
      {running ? <AutoRefresh /> : null}
      {running ? (
        <p className="text-sm text-muted-foreground" role="status">
          Writing the battlecard…
        </p>
      ) : null}
      {!card && !running ? <p className="text-sm text-muted-foreground">No battlecard yet.</p> : null}
      {card?.status === "insufficient_evidence" ? (
        <p className="text-sm text-muted-foreground" role="status">
          Not enough evidence yet: run monitoring and watch this competitor&apos;s pricing or features pages first.
        </p>
      ) : null}
      {card?.status === "ready" ? <BattlecardView card={card} orgSlug={orgSlug} /> : null}
    </div>
  );
}
