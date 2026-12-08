import { z } from "zod";
import { normalizeDomain } from "../brands/domain-name";
import { aliasesSchema } from "../shared/aliases";

const optionalDomainSchema = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value?.trim()) return null;
    const domain = normalizeDomain(value);
    if (!domain) {
      ctx.addIssue({ code: "custom", message: "Enter a valid website domain, e.g. rival.com" });
      return z.NEVER;
    }
    return domain;
  });

export const createCompetitorSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  domain: optionalDomainSchema,
  aliases: aliasesSchema.optional().default([]),
});

export const updateCompetitorSchema = createCompetitorSchema.partial();
