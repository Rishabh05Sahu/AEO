import { withTenant } from "@acknowleg/db";
import { enqueueJob, registerJob, type JobQueue } from "@acknowleg/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { MetaError } from "./graph";
import { capiEvent, type CapiEventName } from "./mapping";
import { metaCapiJob } from "./meta.schema";
import { metaGraphFor } from "./token-store";

/**
 * META-04: sends one lead event to the brand's Meta pixel (dataset) through the Conversions API.
 * Only hashed email, phone and name leave the app. The event id makes Meta deduplicate retries.
 */
export const metaCapiRegistration = registerJob(metaCapiJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id: input.leadId, organizationId } });
    if (!lead) return null;
    const connection = await tx.adPlatformConnection.findFirst({
      where: { brandId: lead.brandId, platform: "meta", capiEnabled: true, pixelId: { not: null } },
      select: { id: true, pixelId: true, capiTestCode: true },
    });
    return { lead, connection };
  });
  if (!loaded) return { status: "lead missing" };
  const { lead, connection } = loaded;
  const record = (metaEventStatus: string, metaEventError: string | null) =>
    withTenant(organizationId, (tx) =>
      tx.lead.update({ where: { id: lead.id }, data: { metaEventStatus, metaEventError } }),
    );
  if (!connection || lead.status === "spam") {
    await record("failed", lead.status === "spam" ? "Marked as spam" : "Conversions API is off");
    return { status: "skipped" };
  }
  try {
    const graph = await metaGraphFor(organizationId, connection.id, cmsHttp());
    const result = await graph.post(
      `/${connection.pixelId}/events`,
      {
        data: [capiEvent(input.event, lead, new Date())],
        ...(connection.capiTestCode ? { test_event_code: connection.capiTestCode } : {}),
      },
      z.object({ events_received: z.number() }),
    );
    await record("sent", null);
    return { status: "sent", event: input.event, received: result.events_received };
  } catch (error) {
    if (error instanceof MetaError && !error.retryable) {
      await record("failed", error.message);
      return { status: "failed", error: error.message };
    }
    throw error;
  }
});

/** Queues an event when the brand sends Conversions API events (no-op otherwise). */
export async function queueCapiEvent(
  queue: JobQueue,
  input: { organizationId: string; brandId: string; leadId: string; event: CapiEventName },
  enabled: boolean,
) {
  if (!enabled) return;
  await enqueueJob(
    queue,
    metaCapiJob,
    { leadId: input.leadId, event: input.event },
    {
      organizationId: input.organizationId,
      idempotencyKey: `capi:${input.leadId}:${input.event}`,
    },
  );
}
