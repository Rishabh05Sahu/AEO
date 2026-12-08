import type { getAds } from "@acknowleg/domain/ads";
import { decideChangeAction } from "@/modules/ads/actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";

type Change = Awaited<ReturnType<typeof getAds>>["changes"][number];
const money = (micros: bigint) => (Number(micros) / 1_000_000).toFixed(2);

/** ADV-20: proposed budget changes, approval, and what the platform did with each. */
export function ChangesList({
  orgSlug,
  brandId,
  changes,
  currency,
  canApprove,
}: {
  orgSlug: string;
  brandId: string;
  changes: Change[];
  currency: string;
  canApprove: boolean;
}) {
  if (changes.length === 0) return <p className="text-sm text-muted-foreground">No proposed changes.</p>;
  return (
    <ul className="divide-y rounded-lg border text-sm" aria-label="Budget changes">
      {changes.map((c) => (
        <li key={c.id} className="space-y-1 p-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={c.status === "failed" ? "destructive" : c.status === "executed" ? "default" : "outline"}>
              {c.status}
            </Badge>
            <span className="font-medium">{c.campaign}</span>
            <span>
              daily budget {money(c.currentValueMicros)} → {money(c.proposedValueMicros)} {currency}
            </span>
            <span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
          </div>
          <p className="text-muted-foreground">{c.reason}</p>
          {c.result ? <p>{c.result}</p> : null}
          {canApprove && c.status === "pending" ? (
            <div className="flex gap-2">
              <ActionButton size="sm" action={decideChangeAction.bind(null, orgSlug, brandId, c.id, "approved")}>
                Approve
              </ActionButton>
              <ActionButton
                size="sm"
                variant="outline"
                action={decideChangeAction.bind(null, orgSlug, brandId, c.id, "rejected")}
              >
                Reject
              </ActionButton>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
