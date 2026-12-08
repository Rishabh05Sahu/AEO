import { z } from "zod";
import { aliasesSchema } from "../shared/aliases";
import { normalizeDomain } from "./domain-name";

const domainSchema = z.string().transform((value, ctx) => {
  const domain = normalizeDomain(value);
  if (!domain) {
    ctx.addIssue({ code: "custom", message: "Enter a valid website domain, e.g. acme.com" });
    return z.NEVER;
  }
  return domain;
});

export const createBrandSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  domain: domainSchema,
  description: z.string().trim().max(2000).optional(),
  aliases: aliasesSchema.optional(),
});

export const updateBrandSchema = createBrandSchema.partial();

export type CreateBrandInput = z.input<typeof createBrandSchema>;
export type UpdateBrandInput = z.input<typeof updateBrandSchema>;
