import { listWebhookEndpoints, WEBHOOK_EVENTS } from "@acknowleg/domain/webhooks";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import {
  createEndpointAction,
  deleteEndpointAction,
  rotateSecretAction,
  setActiveAction,
  testEndpointAction,
} from "@/modules/webhooks/actions";
import { CreateEndpointForm, RotateSecretButton } from "@/modules/webhooks/secret-forms";
import { requireTenant } from "@/server/tenant";
import { ActionButton } from "@/shared/components/action-button";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Webhooks" };

export default async function WebhooksPage({ params }: PageProps<"/o/[orgSlug]/settings/webhooks">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  if (!can(ctx, "webhook:manage")) forbidden();
  const endpoints = await listWebhookEndpoints(ctx);

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Send the same events as in-app alerts to your systems. Each request carries agp-signature: t=<unix time>,v1=<HMAC-SHA256 of “<t>.<raw body>” with the endpoint’s secret>; verify it and reject events older than 5 minutes. Failed deliveries retry for about two days."
      />
      <div className="space-y-6">
        {endpoints.map((e) => (
          <Card key={e.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base break-all">
                {e.url}
                <Badge variant={e.active ? "outline" : "destructive"}>{e.active ? "active" : "paused"}</Badge>
              </CardTitle>
              <CardDescription>
                {e.description ? `${e.description}. ` : ""}
                {e.events.length} event types.{e.disabledReason ? ` ${e.disabledReason}.` : ""}
                {e.failureCount ? ` ${e.failureCount} failed attempts in a row.` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <ActionButton action={testEndpointAction.bind(null, orgSlug, e.id)} variant="outline">
                  Send test event
                </ActionButton>
                <ActionButton action={setActiveAction.bind(null, orgSlug, e.id, !e.active)} variant="outline">
                  {e.active ? "Pause" : "Turn on"}
                </ActionButton>
                <ConfirmActionButton
                  label="Delete"
                  confirmLabel="Delete endpoint"
                  question="Delete this endpoint and its delivery history? Events stop being sent to it."
                  action={deleteEndpointAction.bind(null, orgSlug, e.id)}
                />
              </div>
              <RotateSecretButton action={rotateSecretAction.bind(null, orgSlug, e.id)} />
              <ul className="space-y-1 text-xs" aria-label={`Deliveries to ${e.url}`}>
                {e.deliveries.length === 0 ? <li className="text-muted-foreground">No deliveries yet.</li> : null}
                {e.deliveries.map((d) => (
                  <li key={d.id}>
                    <Badge variant={d.status === "failed" ? "destructive" : "outline"}>{d.status}</Badge>{" "}
                    <code>{d.eventType}</code> · {formatDateTime(d.createdAt)} · {d.attempts} attempt
                    {d.attempts === 1 ? "" : "s"}
                    {d.lastStatusCode ? ` · HTTP ${d.lastStatusCode}` : ""}
                    {d.lastError && d.status !== "succeeded" ? ` · ${d.lastError}` : ""}
                    {d.status === "pending" && d.attempts > 0 ? ` · next try ${formatDateTime(d.nextAttemptAt)}` : ""}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add an endpoint</CardTitle>
          </CardHeader>
          <CardContent>
            <CreateEndpointForm
              action={createEndpointAction.bind(null, orgSlug)}
              events={WEBHOOK_EVENTS.map((x) => ({ type: x.type, label: x.label }))}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
