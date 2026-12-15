import { createLogger } from "@statwide/core";
import { decryptSecret } from "@statwide/core/secrets";
import { withTenant } from "@statwide/db";
import { defineJob, NonRetryableJobError, registerJob } from "@statwide/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { FOLLOW_UP_DAILY_CAP, FOLLOW_UP_REPEAT_DAYS, followUpFirstName } from "../leads/follow-up";
import { MetaError, MetaGraph } from "../meta/graph";
import { templateText } from "./alert.job";
import { E164, whatsappSecretContext } from "./whatsapp.service";

const log = createLogger("whatsapp");
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A form phone number as WhatsApp needs it (+ and country code). Spaces, dashes, dots and
 * brackets are dropped and a leading 00 becomes +; a number without a country code is not
 * guessed and gets no WhatsApp message.
 */
export function whatsappNumber(phone: string | null): string | null {
  const compact = (phone ?? "").replace(/[\s().-]/g, "").replace(/^00/, "+");
  return E164.test(compact) ? compact : null;
}

export const whatsappFollowUpJob = defineJob({
  name: "leads.whatsapp-follow-up",
  input: z.object({ leadId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 120,
  timeoutSeconds: 120,
  concurrency: 2,
});

/**
 * C2.2 on WhatsApp: the brand's approved template (body variables: first name, brand) to a new
 * lead who ticked the WhatsApp opt-in. Same limits as the email: one per number in 30 days, 200
 * per site a day, never to spam. The lead's phone goes only to WhatsApp.
 */
export const whatsappFollowUpRegistration = registerJob(whatsappFollowUpJob, async ({ organizationId, input }) => {
  const now = new Date();
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: input.leadId, organizationId },
      select: {
        id: true,
        name: true,
        phone: true,
        status: true,
        whatsappOptIn: true,
        whatsappFollowUpAt: true,
        brand: { select: { name: true } },
        site: { select: { id: true, followUpWhatsappTemplate: true, followUpWhatsappLanguage: true } },
      },
    });
    if (!lead) return { skip: "lead missing" } as const;
    const to = whatsappNumber(lead.phone);
    if (lead.status === "spam") return { skip: "spam" } as const;
    if (!lead.whatsappOptIn || !to) return { skip: "no opt-in or no international number" } as const;
    if (lead.whatsappFollowUpAt) return { skip: "already sent" } as const;
    const { site } = lead;
    if (!site.followUpWhatsappTemplate || !site.followUpWhatsappLanguage) return { skip: "off" } as const;
    const connection = await tx.whatsappConnection.findUnique({ where: { organizationId } });
    if (!connection) return { skip: "WhatsApp not connected" } as const;
    const [recent, today] = await Promise.all([
      tx.lead.count({
        where: {
          siteId: site.id,
          phone: lead.phone,
          whatsappFollowUpAt: { gte: new Date(now.getTime() - FOLLOW_UP_REPEAT_DAYS * DAY_MS) },
        },
      }),
      tx.lead.count({ where: { siteId: site.id, whatsappFollowUpAt: { gte: new Date(now.getTime() - DAY_MS) } } }),
    ]);
    if (recent > 0) return { skip: "sent to this number recently" } as const;
    if (today >= FOLLOW_UP_DAILY_CAP) return { skip: "daily cap" } as const;
    return { lead, site, connection, to } as const;
  });
  if ("skip" in loaded) return { sent: false, reason: loaded.skip };
  const { lead, site, connection, to } = loaded;

  const graph = new MetaGraph(decryptSecret(connection.secret, whatsappSecretContext(organizationId)), cmsHttp());
  const parameters = [followUpFirstName(lead.name) ?? "there", lead.brand.name].map((text) => ({
    type: "text",
    text: templateText(text),
  }));
  try {
    await graph.post(
      `/${connection.phoneNumberId}/messages`,
      {
        messaging_product: "whatsapp",
        to: to.slice(1),
        type: "template",
        template: {
          name: site.followUpWhatsappTemplate,
          language: { code: site.followUpWhatsappLanguage },
          components: [{ type: "body", parameters }],
        },
      },
      z.object({ messages: z.array(z.object({ id: z.string() })).min(1) }),
    );
  } catch (error) {
    // A rejected template or number is the brand's to fix; the alert connection stays as it is.
    if (error instanceof MetaError && !error.retryable) throw new NonRetryableJobError(error.message);
    throw error;
  }
  await withTenant(organizationId, (tx) =>
    tx.lead.update({ where: { id: lead.id }, data: { whatsappFollowUpAt: now } }),
  );
  log.info({ leadId: lead.id }, "whatsapp follow-up sent");
  return { sent: true };
});
