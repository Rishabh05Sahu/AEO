import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** A visit ends after 30 minutes without events (the common analytics convention). */
export const SESSION_GAP_MS = 30 * 60 * 1000;
export const MAX_CRM_ROWS = 20_000;
export const MAX_ATTRIBUTED_CONTACTS = 50_000;
export const PERIODS = [30, 90, 365] as const;

/** One event from the tracking script (sent with sendBeacon as text/plain JSON). */
export const collectSchema = z.object({
  k: z.string().max(40),
  a: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  t: z.enum(["pageview", "identify", "conversion"]),
  u: z.url().max(2000),
  r: z.string().max(2000).nullish(),
  e: z.string().max(254).optional(),
  n: z.string().max(100).optional(),
});
export type CollectInput = z.infer<typeof collectSchema>;

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "acme.com, https://www.acme.com/pricing shop.acme.com" → ["acme.com", "shop.acme.com"]. */
export const hostsSchema = z.string().transform((value, ctx) => {
  const hosts = new Set<string>();
  for (const part of value.split(/[\s,]+/).filter(Boolean)) {
    const host = part
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split(/[/:?#]/)[0]!
      .replace(/^www\./, "");
    if (!HOST.test(host)) {
      ctx.addIssue({ code: "custom", message: `“${part}” is not a hostname` });
      return z.NEVER;
    }
    hosts.add(host);
  }
  if (hosts.size === 0 || hosts.size > 20) {
    ctx.addIssue({ code: "custom", message: "List 1 to 20 hostnames your pages are served from" });
    return z.NEVER;
  }
  return [...hosts];
});

export const siteInputSchema = z.object({
  allowedHosts: hostsSchema,
  lookbackDays: z.coerce.number().int().min(7).max(365).default(90),
});

export const attributeJob = defineJob({
  name: "revenue.attribute",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 60,
  timeoutSeconds: 600,
  concurrency: 1,
});

export const crmSyncJob = defineJob({
  name: "crm.sync",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 60,
  timeoutSeconds: 900,
  concurrency: 1,
});
