import { LEAD_STATUSES } from "@statwide/domain/leads";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { SelectForm } from "@/shared/components/select-form";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { assignLeadAction, deleteLeadAction, updateLeadStatusAction } from "../lead-actions";

interface LeadRow {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  company: string | null;
  message: string | null;
  formName: string | null;
  pageUrl: string;
  channel: string;
  aiTouch: string;
  aiTouchEngine: string | null;
  status: string;
  crmStatus: string | null;
  crmError: string | null;
  createdAt: Date;
  score: number;
  temperature: "hot" | "warm" | "cold";
  reasons: string[];
  assignedUserId: string | null;
  assignedUser: { name: string } | null;
}

const TEMPERATURE_STYLE = {
  hot: "bg-red-600 text-white",
  warm: "bg-amber-500 text-white",
  cold: "bg-muted text-muted-foreground",
} as const;

/** CNV-03: the lead's score; hovering (or reading with a screen reader) lists why. */
function ScoreBadge({ lead }: { lead: LeadRow }) {
  const why = lead.reasons.length ? lead.reasons.join("; ") : "No signals yet";
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TEMPERATURE_STYLE[lead.temperature]}`}
      title={why}
      aria-label={`Score ${lead.score}, ${lead.temperature}: ${why}`}
    >
      {lead.temperature} · {lead.score}
    </span>
  );
}

function AiBadge({ lead }: { lead: LeadRow }) {
  if (lead.aiTouch === "direct") return <Badge>{lead.aiTouchEngine ?? "AI"} · direct</Badge>;
  if (lead.aiTouch === "assisted") return <Badge variant="secondary">{lead.aiTouchEngine ?? "AI"} · assisted</Badge>;
  return <Badge variant="outline">{lead.channel === "unknown" ? "Not tracked" : lead.channel}</Badge>;
}

const path = (url: string) => URL.parse(url)?.pathname ?? url;

export function LeadsTable(props: {
  orgSlug: string;
  brandId: string;
  leads: LeadRow[];
  canUpdate: boolean;
  canDelete: boolean;
  /** Members who can own leads (C2.4). */
  owners: { id: string; name: string }[];
}) {
  if (props.leads.length === 0) return <p className="text-sm text-muted-foreground">No leads in this period.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Received</TableHead>
          <TableHead>Score</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Form and page</TableHead>
          <TableHead>Owner</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.leads.map((lead) => (
          <TableRow key={lead.id} aria-label={`Lead ${lead.email}`}>
            <TableCell className="align-top text-xs whitespace-nowrap">{formatDateTime(lead.createdAt)}</TableCell>
            <TableCell className="align-top">
              <ScoreBadge lead={lead} />
            </TableCell>
            <TableCell className="max-w-80 align-top text-sm">
              <div className="font-medium">{lead.name ?? lead.email}</div>
              {lead.name ? <div>{lead.email}</div> : null}
              {lead.phone ? <div>{lead.phone}</div> : null}
              {lead.company ? <div className="text-muted-foreground">{lead.company}</div> : null}
              {lead.message ? <p className="mt-1 line-clamp-3 text-muted-foreground">{lead.message}</p> : null}
            </TableCell>
            <TableCell className="space-y-1 align-top">
              <AiBadge lead={lead} />
              {lead.crmStatus ? (
                <div className="text-xs text-muted-foreground" title={lead.crmError ?? undefined}>
                  HubSpot: {lead.crmStatus === "sent" ? "sent" : lead.crmStatus === "pending" ? "sending…" : "failed"}
                  {lead.crmStatus === "failed" && lead.crmError ? ` (${lead.crmError})` : ""}
                </div>
              ) : null}
            </TableCell>
            <TableCell className="align-top text-xs">
              {lead.formName ? <div>{lead.formName}</div> : null}
              <div className="text-muted-foreground">{path(lead.pageUrl)}</div>
            </TableCell>
            <TableCell className="align-top text-sm">
              {props.canUpdate ? (
                <SelectForm
                  action={assignLeadAction.bind(null, props.orgSlug, props.brandId, lead.id)}
                  name="userId"
                  label={`Owner of ${lead.email}`}
                  hideLabel
                  options={[
                    { value: "", label: "Unassigned" },
                    ...props.owners.map((o) => ({ value: o.id, label: o.name })),
                    ...(lead.assignedUserId && !props.owners.some((o) => o.id === lead.assignedUserId)
                      ? [
                          {
                            value: lead.assignedUserId,
                            label: `${lead.assignedUser?.name ?? "Former member"} (no access)`,
                          },
                        ]
                      : []),
                  ]}
                  defaultValue={lead.assignedUserId ?? ""}
                  submitLabel="Assign"
                />
              ) : (
                (lead.assignedUser?.name ?? "Unassigned")
              )}
            </TableCell>
            <TableCell className="space-y-2 align-top">
              {props.canUpdate ? (
                <SelectForm
                  action={updateLeadStatusAction.bind(null, props.orgSlug, props.brandId, lead.id)}
                  name="status"
                  label={`Status of ${lead.email}`}
                  hideLabel
                  options={LEAD_STATUSES.map((s) => ({ value: s, label: s }))}
                  defaultValue={lead.status}
                  submitLabel="Save"
                />
              ) : (
                <Badge variant="outline">{lead.status}</Badge>
              )}
              {props.canDelete ? (
                <ConfirmActionButton
                  label="Delete"
                  confirmLabel="Delete for good"
                  question="Delete this lead and its contact details?"
                  action={deleteLeadAction.bind(null, props.orgSlug, props.brandId, lead.id)}
                  size="sm"
                />
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
