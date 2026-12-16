import { ActionForm } from "@/shared/components/action-form";
import { formatDateTime } from "@/shared/utilities/format";
import { setReportScheduleAction } from "./actions";

/** A16: who receives a report link by email, and how often. */
export function ReportScheduleForm(props: {
  orgSlug: string;
  brandId: string;
  link: {
    id: string;
    frequency: string | null;
    recipients: string[];
    nextSendAt: Date | null;
    lastSentAt: Date | null;
  };
}) {
  const { link } = props;
  return (
    <ActionForm
      action={setReportScheduleAction.bind(null, props.orgSlug, props.brandId, link.id)}
      submitLabel="Save emails"
      className="grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end"
    >
      <label className="grid gap-1 text-xs font-medium">
        Email it
        <select
          name="frequency"
          defaultValue={link.frequency ?? "off"}
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="off">Never</option>
          <option value="weekly">Weekly (Mon)</option>
          <option value="monthly">Monthly (1st)</option>
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        To (up to 10, comma separated)
        <input
          name="recipients"
          defaultValue={link.recipients.join(", ")}
          placeholder="ceo@client.com, cmo@client.com"
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        />
      </label>
      <p className="text-xs text-muted-foreground sm:col-span-3">
        {link.frequency && link.nextSendAt
          ? `Next email ${formatDateTime(link.nextSendAt)} (06:00 UTC).`
          : "Sends the headline figures and this link under your report name; replies go to you."}
        {link.lastSentAt ? ` Last sent ${formatDateTime(link.lastSentAt)}.` : ""}
      </p>
    </ActionForm>
  );
}
