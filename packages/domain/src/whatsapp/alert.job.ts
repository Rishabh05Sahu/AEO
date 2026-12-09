import { createLogger } from "@statwide/core";
import { decryptSecret } from "@statwide/core/secrets";
import { withTenant } from "@statwide/db";
import { defineJob, NonRetryableJobError, registerJob } from "@statwide/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { leadAlertRecipients } from "../leads/alert-recipients";
import { pagePath } from "../leads/sanitize";
import { MetaError, MetaGraph } from "../meta/graph";
import { whatsappSecretContext } from "./whatsapp.service";

const log = createLogger("whatsapp");

export const whatsappLeadAlertJob = defineJob({
  name: "leads.whatsapp-alert",
  input: z.object({ leadId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 60,
  timeoutSeconds: 120,
  concurrency: 2,
});

/** WhatsApp template parameters: plain text, no line breaks or tabs, at most 60 characters. */
export const templateText = (value: string) =>
  value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{4,}/g, "   ")
    .trim()
    .slice(0, 60) || "—";

function headline(lead: { aiTouch: string; aiTouchEngine: string | null }): string {
  if (lead.aiTouch === "direct") return `from ${lead.aiTouchEngine ?? "an AI assistant"}`;
  if (lead.aiTouch === "assisted") return `AI-assisted (${lead.aiTouchEngine ?? "AI assistant"})`;
  return "from the website";
}

/**
 * C2.4: a WhatsApp message to each lead-alert recipient who added a WhatsApp number. Only the
 * brand, source, first name and page go to WhatsApp; email and phone stay in the app.
 */
export const whatsappLeadAlertRegistration = registerJob(whatsappLeadAlertJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: input.leadId, organizationId },
      select: {
        brandId: true,
        assignedUserId: true,
        status: true,
        name: true,
        pageUrl: true,
        aiTouch: true,
        aiTouchEngine: true,
        brand: { select: { name: true } },
      },
    });
    const connection = await tx.whatsappConnection.findUnique({ where: { organizationId } });
    if (!lead || lead.status === "spam" || !connection) return null;
    const recipients = (await leadAlertRecipients(tx, organizationId, lead)).filter((r) => r.whatsappNumber);
    return { lead, connection, recipients };
  });
  if (!loaded) return { sent: 0, reason: "lead missing, spam, or WhatsApp not connected" };
  const { lead, connection, recipients } = loaded;
  if (recipients.length === 0) return { sent: 0, reason: "no recipients with a WhatsApp number" };

  const graph = new MetaGraph(decryptSecret(connection.secret, whatsappSecretContext(organizationId)), cmsHttp());
  const parameters = [
    lead.brand.name,
    headline(lead),
    lead.name?.trim().split(/\s+/)[0] ?? "",
    pagePath(lead.pageUrl),
  ].map((text) => ({ type: "text", text: templateText(text) }));
  let sent = 0;
  for (const r of recipients) {
    try {
      await graph.post(
        `/${connection.phoneNumberId}/messages`,
        {
          messaging_product: "whatsapp",
          to: r.whatsappNumber!.slice(1),
          type: "template",
          template: {
            name: connection.templateName,
            language: { code: connection.templateLanguage },
            components: [{ type: "body", parameters }],
          },
        },
        z.object({ messages: z.array(z.object({ id: z.string() })).min(1) }),
      );
      sent++;
    } catch (error) {
      if (error instanceof MetaError && !error.retryable) {
        await withTenant(organizationId, (tx) =>
          tx.whatsappConnection.update({
            where: { id: connection.id },
            data: { status: "error", statusMessage: error.message.slice(0, 300) },
          }),
        );
        throw new NonRetryableJobError(error.message);
      }
      throw error;
    }
  }
  if (connection.status !== "active")
    await withTenant(organizationId, (tx) =>
      tx.whatsappConnection.update({ where: { id: connection.id }, data: { status: "active", statusMessage: null } }),
    );
  log.info({ recipients: recipients.length, sent }, "whatsapp lead alerts");
  return { sent, recipients: recipients.length };
});
