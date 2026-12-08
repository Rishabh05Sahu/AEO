import { randomBytes } from "node:crypto";
import { setContentWriterOverride, FixtureContentWriter } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  createConnection,
  createDocument,
  decideReview,
  getContentDocument,
  requestDraft,
  requestPublication,
  requestReview,
  saveVersion,
  setCmsHttpOverride,
} from "@acknowleg/domain/content";
import { createClaim } from "@acknowleg/domain/factcheck";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeWordPress } from "../setup/fake-wordpress";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const PASSWORD = "abcd EFGH ijkl MNOP qrst UVWX";
let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let wp: ReturnType<typeof fakeWordPress>;
let minutes = 0;

/** Runs a request against a recording queue, then delivers what it queued (retryCount picks the attempt). */
async function run<T>(request: (q: ReturnType<typeof recordingQueue>) => Promise<T>, retryCount = 0): Promise<T> {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  const queue = recordingQueue();
  let result: T;
  try {
    result = await request(queue);
  } finally {
    vi.restoreAllMocks();
  }
  for (const envelope of queue.sent) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = registrationFor(jobName);
    await executeDelivery(registration, envelope, { retryCount, retryLimit: registration.definition.retryLimit }).catch(
      () => undefined,
    );
  }
  return result;
}

const detail = (documentId: string) => getContentDocument(org.ctx, brandId, documentId);

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
afterAll(() => {
  delete process.env.SECRETS_ENCRYPTION_KEY;
});

beforeEach(async () => {
  await resetDatabase();
  setContentWriterOverride(new FixtureContentWriter());
  wp = fakeWordPress({ username: "editor", password: PASSWORD });
  setCmsHttpOverride(wp.http);
  org = await createTenant("Content Org");
  const user = await seedUser("Writer");
  await seedMembership(org.organizationId, user.id, "member");
  member = await resolveTenantById(user.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createClaim(org.ctx, brandId, { type: "pricing", text: "Acme Pro costs $49 per month." });
});

afterEach(() => {
  setContentWriterOverride(undefined);
  setCmsHttpOverride(undefined);
});

async function approvedDocument() {
  const prompt = await createPrompt(org.ctx, brandId, { text: "how much does acme cost" });
  const document = await createDocument(member, brandId, {
    type: "faq",
    title: "Acme pricing FAQ",
    promptIds: [prompt.id],
  });
  await run((q) => requestDraft(member, q, brandId, document.id));
  const review = await requestReview(member, brandId, document.id);
  await decideReview(org.ctx, brandId, document.id, review.id, { decision: "approved" });
  return document;
}

async function connect() {
  const connection = await run((q) =>
    createConnection(org.ctx, q, brandId, {
      siteUrl: "https://blog.example/",
      username: "editor",
      applicationPassword: PASSWORD,
    }),
  );
  return connection.id;
}

describe("Content Studio", () => {
  it("writes a grounded draft, flags unsupported numbers in edits and scores every version", async () => {
    const document = await createDocument(member, brandId, {
      type: "article",
      title: "Acme pricing explained",
      questions: ["How much does Acme cost?"],
      outline: ["Plans"],
    });
    await run((q) => requestDraft(member, q, brandId, document.id));
    let data = await detail(document.id);
    expect(data.document.generationStatus).toBeNull();
    expect(data.document.evidence).toEqual([
      { id: "C1", text: "Acme states: Acme Pro costs $49 per month.", link: null },
    ]);
    expect(data.versions[0]).toMatchObject({ number: 1, origin: "generated", engine: "fixture", flags: [] });
    expect(data.versions[0]!.body).toContain("## Plans\n\nAcme states: Acme Pro costs $49 per month.");
    expect(data.versions[0]!.score.version).toBe("content-score-v1");

    await saveVersion(member, brandId, document.id, {
      body: `${data.versions[0]!.body}\nTeams save 40% with Acme.`,
      metaDescription: "",
    });
    data = await detail(document.id);
    expect(data.versions[0]).toMatchObject({
      number: 2,
      origin: "edited",
      flags: [{ excerpt: "Teams save 40% with Acme.", numbers: ["40"] }],
    });
    expect(data.versions[0]!.score.checks.find((c) => c.id === "facts")?.passed).toBe(false);
    expect(await getOwnerDb().usageEvent.count({ where: { organizationId: org.organizationId } })).toBe(1);
  });

  it("requires a different approver (owners may self-approve) and reopens on edit", async () => {
    const document = await createDocument(member, brandId, { type: "faq", title: "Acme FAQ" });
    await expect(requestReview(member, brandId, document.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await saveVersion(member, brandId, document.id, { body: "Acme answers.", metaDescription: "" });
    const review = await requestReview(member, brandId, document.id);
    await expect(decideReview(member, brandId, document.id, review.id, { decision: "approved" })).rejects.toMatchObject(
      {
        code: "FORBIDDEN",
      },
    );
    await decideReview(org.ctx, brandId, document.id, review.id, {
      decision: "changes_requested",
      comment: "Add pricing",
    });
    expect((await detail(document.id)).document.status).toBe("draft");

    const own = await requestReview(org.ctx, brandId, document.id);
    await decideReview(org.ctx, brandId, document.id, own.id, { decision: "approved" });
    expect((await detail(document.id)).document).toMatchObject({ status: "approved" });
    expect(
      await getOwnerDb().auditLog.count({
        where: { action: "content.approved", metadata: { path: ["selfApproval"], equals: true } },
      }),
    ).toBe(1);
    expect(await getOwnerDb().notification.count({ where: { kind: "content.review_requested" } })).toBeGreaterThan(0);

    await saveVersion(member, brandId, document.id, { body: "Acme answers, edited.", metaDescription: "" });
    expect((await detail(document.id)).document.status).toBe("draft");
  });

  it("stores the CMS password encrypted, verifies it and reports bad credentials", async () => {
    const id = await connect();
    const row = await getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "ok", statusMessage: "Signed in as Editor", siteUrl: "https://blog.example" });
    expect(row.secret).not.toContain("abcd");
    expect(JSON.stringify(await getOwnerDb().auditLog.findMany())).not.toContain("abcd");

    const bad = await run((q) =>
      createConnection(org.ctx, q, brandId, {
        siteUrl: "https://blog.example",
        username: "editor",
        applicationPassword: "wrong-password",
      }),
    );
    expect(await getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id: bad.id } })).toMatchObject({
      status: "failed",
    });
    await expect(
      createConnection(member, recordingQueue(), brandId, {
        siteUrl: "https://x.example",
        username: "a",
        applicationPassword: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("publishes the approved version once, updates the same post later, and rolls back", async () => {
    const document = await approvedDocument();
    const connectionId = await connect();
    await expect(
      requestPublication(member, recordingQueue(), brandId, document.id, { connectionId, mode: "draft" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await run((q) => requestPublication(org.ctx, q, brandId, document.id, { connectionId, mode: "draft" }));
    expect(wp.posts).toHaveLength(1);
    expect(wp.posts[0]).toMatchObject({ id: 100, title: "Acme pricing FAQ", status: "draft" });
    expect(wp.posts[0]!.content).toContain("<h2>Frequently asked questions</h2>");
    let publications = (await detail(document.id)).publications;
    expect(publications[0]).toMatchObject({
      status: "succeeded",
      remotePostId: 100,
      action: "created",
      remoteStatus: "draft",
    });

    await run((q) => requestPublication(org.ctx, q, brandId, document.id, { connectionId, mode: "publish" }));
    expect(wp.posts).toHaveLength(1);
    expect(wp.posts[0]!.status).toBe("publish");
    publications = (await detail(document.id)).publications;
    expect(publications[0]).toMatchObject({ action: "updated", remotePostId: 100 });

    // Edit, approve and publish version 2, then roll back to version 1.
    await saveVersion(member, brandId, document.id, { body: "## New\n\nRewritten answer.", metaDescription: "" });
    const review = await requestReview(member, brandId, document.id);
    await decideReview(org.ctx, brandId, document.id, review.id, { decision: "approved" });
    await run((q) => requestPublication(org.ctx, q, brandId, document.id, { connectionId, mode: "publish" }));
    expect(wp.posts[0]!.content).toBe("<h2>New</h2>\n<p>Rewritten answer.</p>");
    const v1 = (await detail(document.id)).versions.find((v) => v.number === 1)!;
    await run((q) =>
      requestPublication(org.ctx, q, brandId, document.id, { connectionId, mode: "publish", versionId: v1.id }),
    );
    expect(wp.posts).toHaveLength(1);
    expect(wp.posts[0]!.content).toContain("Frequently asked questions");
  });

  it("does not create a duplicate post when a retry follows a lost response, and schedules", async () => {
    const document = await approvedDocument();
    const connectionId = await connect();
    wp.state.failAfterNextWrite = true;
    const publication = await run((q) =>
      requestPublication(org.ctx, q, brandId, document.id, {
        connectionId,
        mode: "schedule",
        scheduledFor: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );
    expect(await getOwnerDb().contentPublication.findUniqueOrThrow({ where: { id: publication.id } })).toMatchObject({
      status: "queued",
    });
    expect(wp.posts).toHaveLength(1);

    const jobRun = await getOwnerDb().jobRun.findFirstOrThrow({ where: { jobName: "content.publish" } });
    await executeDelivery(
      registrationFor("content.publish"),
      { jobRunId: jobRun.id, organizationId: org.organizationId },
      { retryCount: 1, retryLimit: 2 },
    );
    expect(wp.posts).toHaveLength(1);
    expect(wp.posts[0]).toMatchObject({ status: "future" });
    expect(wp.posts[0]!.date_gmt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    expect(await getOwnerDb().contentPublication.findUniqueOrThrow({ where: { id: publication.id } })).toMatchObject({
      status: "succeeded",
      action: "updated",
      remotePostId: 100,
    });
  });

  it("refuses unapproved documents and enforces tenancy", async () => {
    const document = await createDocument(member, brandId, { type: "faq", title: "Acme FAQ" });
    const connectionId = await connect();
    await expect(
      requestPublication(org.ctx, recordingQueue(), brandId, document.id, { connectionId, mode: "publish" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(createDocument(member, brandId, { type: "comparison", title: "Acme vs" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getContentDocument(viewer, brandId, document.id)).document.title).toBe("Acme FAQ");
    expect(JSON.stringify(await getContentDocument(viewer, brandId, document.id))).not.toContain("v1:");
    await expect(createDocument(viewer, brandId, { type: "faq", title: "Nope" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other Org");
    await expect(getContentDocument(other.ctx, brandId, document.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
