import { withTenant, type Prisma } from "@acknowleg/db";

export function findJobRun(organizationId: string, jobRunId: string) {
  return withTenant(organizationId, (tx) => tx.jobRun.findFirst({ where: { id: jobRunId, organizationId } }));
}

export function updateJobRun(organizationId: string, jobRunId: string, data: Prisma.JobRunUpdateInput) {
  return withTenant(organizationId, (tx) => tx.jobRun.update({ where: { id: jobRunId }, data }));
}

/** Errors are stored for operators and users; never include secrets or stack traces. */
export function serializeError(error: unknown): Prisma.InputJsonObject {
  if (error instanceof Error) return { name: error.name, message: error.message };
  return { name: "Error", message: String(error) };
}
