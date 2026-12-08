import type { getContentDocument } from "@acknowleg/domain/content";
import { decideReviewAction, requestReviewAction } from "@/modules/content/actions";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { Button } from "@/shared/components/ui/button";
import { formatDateTime } from "@/shared/utilities/format";

type Data = Awaited<ReturnType<typeof getContentDocument>>;

const DECISION: Record<string, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  changes_requested: "Changes requested",
  cancelled: "Cancelled (edited)",
};

interface ReviewPanelProps {
  orgSlug: string;
  brandId: string;
  data: Data;
  canWrite: boolean;
  canApprove: boolean;
}

/** CNT-40: request approval of the latest version; approvers approve or send it back. */
export function ReviewPanel({ orgSlug, brandId, data, canWrite, canApprove }: ReviewPanelProps) {
  const { document, reviews, versions } = data;
  const pending = reviews.find((r) => r.status === "pending");
  return (
    <div className="space-y-3 text-sm">
      {canWrite && document.status === "draft" && versions.length ? (
        <ActionButton action={requestReviewAction.bind(null, orgSlug, brandId, document.id)}>
          Request review of v{versions[0]!.number}
        </ActionButton>
      ) : null}
      {pending && canApprove ? (
        <ActionForm
          action={decideReviewAction.bind(null, orgSlug, brandId, document.id, pending.id)}
          submitLabel="Approve"
          submitName="decision"
          submitValue="approved"
          className="rounded-lg border p-3"
          extraButtons={
            <Button type="submit" name="decision" value="changes_requested" variant="outline">
              Request changes
            </Button>
          }
        >
          <p>
            v{pending.version.number} requested by {pending.requestedBy ?? "a former member"}.
          </p>
          <label className="grid gap-1.5 font-medium">
            Comment (optional)
            <textarea
              name="comment"
              rows={2}
              maxLength={2000}
              className="rounded-md border border-input p-2 font-normal"
            />
          </label>
        </ActionForm>
      ) : null}
      {reviews.length ? (
        <ul className="space-y-1" aria-label="Reviews">
          {reviews.map((r) => (
            <li key={r.id}>
              v{r.version.number}: {DECISION[r.status]}
              {r.decidedBy ? ` by ${r.decidedBy}` : ""} · {formatDateTime(r.decidedAt ?? r.createdAt)}
              {r.comment ? <span className="block text-muted-foreground">“{r.comment}”</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Not reviewed yet.</p>
      )}
    </div>
  );
}
