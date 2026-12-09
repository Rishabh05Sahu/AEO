import { getAssistantOverview } from "@statwide/domain/assistant";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { updateAssistantAction } from "@/modules/revenue/assistant-actions";
import { RevenueNav } from "@/modules/revenue/components/revenue-nav";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Website assistant" };

export default async function AssistantPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/revenue/assistant">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "revenue:read")) forbidden();
  const data = await getAssistantOverview(ctx, brand.id);
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="assistant" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Website AI assistant</CardTitle>
          <CardDescription>
            A chat on your website that answers visitors only from your verified facts ({data.evidenceCount} available:
            active claims on the{" "}
            <Link href={`/o/${orgSlug}/brands/${brand.id}/facts` as Route} className="underline">
              Facts
            </Link>{" "}
            tab and the brand description). Numbers that are not in those facts are blocked, links are removed, and when
            it cannot answer it asks for the visitor&apos;s email, which arrives in Leads. Each reply uses one AI call
            from your monthly plan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {!data.site ? (
            <p className="text-muted-foreground">Set up the tracking script on the Attribution tab first.</p>
          ) : (
            <>
              {can(ctx, "revenue:manage") ? (
                <ActionForm action={updateAssistantAction.bind(null, orgSlug, brand.id)} submitLabel="Save">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="enabled" defaultChecked={data.site.assistantEnabled} />
                    Show the assistant on pages whose script tag has data-assistant
                  </label>
                  <FormField
                    name="greeting"
                    label="Greeting ({brand} is replaced by the brand name)"
                    defaultValue={data.site.assistantGreeting ?? ""}
                    placeholder="Hi! Ask me anything about {brand}."
                    maxLength={200}
                  />
                  <FormField
                    name="bookingUrl"
                    label="Booking link (optional): shown as Book a meeting when the assistant hands a visitor to sales"
                    defaultValue={data.site.assistantBookingUrl ?? ""}
                    placeholder="https://calendly.com/your-team/demo"
                    type="url"
                    maxLength={500}
                  />
                </ActionForm>
              ) : (
                <p>Assistant is {data.site.assistantEnabled ? "on" : "off"}.</p>
              )}
              {data.evidenceCount === 0 ? (
                <p className="rounded-md border border-amber-500 p-3" role="note">
                  No verified facts yet: the assistant will only offer to take contact details. Add claims on the Facts
                  tab or a brand description.
                </p>
              ) : null}
              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs" aria-label="Assistant snippet">
                {`<script async src="${appUrl}/t.js" data-key="${data.site.publicKey}" data-assistant></script>`}
              </pre>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent conversations</CardTitle>
          <CardDescription>
            The 50 most recent, newest first. Visitor messages are shown as they were typed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.conversations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No conversations yet.</p>
          ) : (
            <ul className="space-y-4" aria-label="Assistant conversations">
              {data.conversations.map((c) => (
                <li key={c.id} className="rounded-md border p-3 text-sm">
                  <p className="mb-2 text-xs text-muted-foreground">
                    {formatDateTime(c.createdAt)} · {URL.parse(c.pageUrl)?.pathname ?? c.pageUrl}
                    {c.lead ? ` · lead: ${c.lead.email}` : ""}
                  </p>
                  {c.messages.map((m, i) => (
                    <p key={i} className={m.role === "visitor" ? "font-medium" : "text-muted-foreground"}>
                      {m.role === "visitor" ? "Visitor: " : "Assistant: "}
                      {m.text}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
