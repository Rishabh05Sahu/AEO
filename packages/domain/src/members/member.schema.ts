import { z } from "zod";

export const membershipRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);

export const changeMemberRoleSchema = z.object({
  membershipId: z.uuid(),
  role: membershipRoleSchema,
});

export type ChangeMemberRoleInput = z.input<typeof changeMemberRoleSchema>;
