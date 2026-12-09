import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setEmailTransportOverride, type EmailMessage } from "@statwide/domain/email";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { assignLead, getLeadRouting, listLeads, recordLead, updateLeadRouting } from "@statwide/domain/leads";
import { createTrackingSite } from "@statwide/domain/revenue";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let ana: TenantContext;
let ben: TenantContext;
let viewerId: string;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let emails: EmailMessage[];

const ORIGIN = "https://www.acme.com";
const submit = (email: string) =>
  recordLead({ k: key, u: `${ORIGIN}/contact`, f: "Contact", email }, { origin: ORIGIN, queue });

async function drain() {
  for (const envelope of queue.sent.splice(0)) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}
const ownerOf = async (email: string) =>
  (await getOwnerDb().lead.findFirstOrThrow({ where: { email } })).assignedUserId;

beforeEach(async () => {
  await resetDatabase();
  emails = [];
  setEmailTransportOverride((m) => {
    emails.push(m);
    return Promise.resolve();
  });
  queue = recordingQueue();
  org = await createTenant("Routing Org");
  for (const [name, set] of [
    ["Ana", (c: TenantContext) => (ana = c)],
    ["Ben", (c: TenantContext) => (ben = c)],
  ] as const) {
    const u = await seedUser(name);
    await seedMembership(org.organizationId, u.id, "member");
    set(await resolveTenantById(u.id, org.organizationId));
  }
  const v = await seedUser("Viewer");
  await seedMembership(org.organizationId, v.id, "viewer");
  viewerId = v.id;
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => setEmailTransportOverride(undefined));

describe("lead routing (C2.4)", () => {
  it("hands new leads round-robin and emails only the owner", async () => {
    await expect(updateLeadRouting(ana, brandId, { enabled: true, userIds: [ana.userId] })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(updateLeadRouting(org.ctx, brandId, { enabled: true, userIds: [viewerId] })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await updateLeadRouting(org.ctx, brandId, { enabled: true, userIds: [ana.userId, ben.userId] });
    expect((await getLeadRouting(ana, brandId)).owners.map((o) => o.id)).not.toContain(viewerId);

    for (const e of ["l1@corp.test", "l2@corp.test", "l3@corp.test"]) await submit(e);
    expect([await ownerOf("l1@corp.test"), await ownerOf("l2@corp.test"), await ownerOf("l3@corp.test")]).toEqual([
      ana.userId,
      ben.userId,
      ana.userId,
    ]);

    await drain();
    const anaEmail = (await getOwnerDb().user.findUniqueOrThrow({ where: { id: ana.userId } })).email;
    const alerts = emails.filter((m) => m.text.includes("l1@corp.test"));
    expect(alerts.map((m) => m.to)).toEqual([anaEmail]);
    expect(alerts[0]!.subject).toContain("assigned to you");

    const mine = await listLeads(ben, brandId, { owner: "me" });
    expect(mine.leads.map((l) => l.email)).toEqual(["l2@corp.test"]);
    expect(mine.leads[0]!.assignedUser?.name).toBe("Ben");
  });

  it("skips members who lost access, and lets a member reassign by hand", async () => {
    await updateLeadRouting(org.ctx, brandId, { enabled: true, userIds: [ana.userId, ben.userId] });
    await getOwnerDb().membership.updateMany({
      where: { organizationId: org.organizationId, userId: ben.userId },
      data: { role: "viewer" },
    });
    await submit("a@corp.test");
    await submit("b@corp.test");
    expect([await ownerOf("a@corp.test"), await ownerOf("b@corp.test")]).toEqual([ana.userId, ana.userId]);

    const { leads } = await listLeads(ana, brandId);
    const lead = leads.find((l) => l.email === "b@corp.test")!;
    await expect(assignLead(ana, lead.id, viewerId)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await assignLead(ana, lead.id, org.userId);
    expect(await ownerOf("b@corp.test")).toBe(org.userId);
    await assignLead(ana, lead.id, "");
    expect(await ownerOf("b@corp.test")).toBeNull();
    expect((await listLeads(ana, brandId, { owner: "none" })).leads.map((l) => l.email)).toEqual(["b@corp.test"]);
  });

  it("leaves leads unassigned and alerts everyone while routing is off", async () => {
    await submit("x@corp.test");
    expect(await ownerOf("x@corp.test")).toBeNull();
    await drain();
    expect(emails.filter((m) => m.text.includes("x@corp.test")).length).toBeGreaterThan(1);
  });
});
