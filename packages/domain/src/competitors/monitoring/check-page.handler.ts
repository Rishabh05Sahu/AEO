import { createHash } from "node:crypto";
import { withTenant } from "@acknowleg/db";
import { registerJob } from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { notifyMembers } from "../../notifications";
import { extractSnapshotFacts, FACT_PAGE_KINDS } from "../facts/extract-facts";
import { extractSnapshotPricing } from "../pricing/extract-pricing";
import { diffLines, MAX_STORED_LINES } from "./diff-lines";
import { fetchAllowedPage } from "./fetch-page";
import { htmlToText } from "./page-text";
import { checkPageJob, WATCHED_PAGE_KIND_LABELS, type CheckPageOutput } from "./watched-page.schema";

const result = (outcome: CheckPageOutput["outcome"], status: string, extra: Partial<CheckPageOutput> = {}) => ({
  outcome,
  status,
  added: 0,
  removed: 0,
  changeId: null,
  ...extra,
});

/** Re-reads one competitor page; stores a snapshot and a change (with alert) when its text changed. */
export const checkPageRegistration = registerJob(checkPageJob, async (ctx): Promise<CheckPageOutput> => {
  const { organizationId, jobRunId } = ctx;
  const page = await withTenant(organizationId, (tx) =>
    tx.competitorPage.findFirst({
      where: { id: ctx.input.pageId, organizationId },
      include: {
        competitor: { select: { name: true } },
        snapshots: { orderBy: { fetchedAt: "desc" }, take: 1 },
      },
    }),
  );
  if (!page || !page.isActive) return result("skipped", "Page removed or paused");
  const markStatus = (status: string) =>
    withTenant(organizationId, (tx) =>
      tx.competitorPage.update({ where: { id: page.id }, data: { lastStatus: status, lastCheckedAt: new Date() } }),
    );

  const fetched = await fetchAllowedPage(page.url);
  if (!fetched.ok) {
    await markStatus(fetched.status);
    return result(fetched.blocked ? "blocked" : "failed", fetched.status);
  }
  const text = htmlToText(fetched.html);
  if (text.lines.length === 0) {
    const status = "No readable text in the HTML (the page may need JavaScript)";
    await markStatus(status);
    return result("failed", status);
  }
  const body = text.lines.join("\n");
  const contentHash = createHash("sha256").update(body).digest("hex");
  const previous = page.snapshots[0];
  if (previous?.contentHash === contentHash) {
    await markStatus("Unchanged");
    return result("unchanged", "Unchanged");
  }

  const storage = getStorage();
  const before = previous ? new TextDecoder().decode((await storage.get(previous.textKey)) ?? new Uint8Array()) : null;
  const diff = before === null ? null : diffLines(before.split("\n"), text.lines);
  if (diff && diff.added.length === 0 && diff.removed.length === 0) {
    await markStatus("Unchanged (content reordered)");
    return result("unchanged", "Unchanged (content reordered)");
  }

  const textKey = tenantKey(organizationId, "competitor-pages", page.id, `${jobRunId}.txt`);
  const rawKey = tenantKey(organizationId, "competitor-pages", page.id, `${jobRunId}.html`);
  await storage.put(textKey, body, "text/plain");
  await storage.put(rawKey, fetched.html, "text/html");

  let snapshotId = "";
  const output = await withTenant(organizationId, async (tx) => {
    const now = new Date();
    const snapshot = await tx.competitorPageSnapshot.create({
      data: {
        organizationId,
        pageId: page.id,
        jobRunId,
        fetchedAt: now,
        httpStatus: 200,
        finalUrl: fetched.finalUrl,
        title: text.title,
        contentHash,
        lineCount: text.lines.length,
        textKey,
        rawKey,
      },
    });
    snapshotId = snapshot.id;
    if (!previous || !diff) {
      await tx.competitorPage.update({
        where: { id: page.id },
        data: { lastStatus: "First snapshot saved", lastCheckedAt: now },
      });
      return result("first", "First snapshot saved");
    }
    const change = await tx.competitorPageChange.create({
      data: {
        organizationId,
        brandId: page.brandId,
        pageId: page.id,
        beforeSnapshotId: previous.id,
        afterSnapshotId: snapshot.id,
        addedLines: diff.added.slice(0, MAX_STORED_LINES),
        removedLines: diff.removed.slice(0, MAX_STORED_LINES),
        addedCount: diff.added.length,
        removedCount: diff.removed.length,
      },
    });
    const status = `Changed: ${diff.added.length} lines added, ${diff.removed.length} removed`;
    await tx.competitorPage.update({
      where: { id: page.id },
      data: { lastStatus: status, lastCheckedAt: now, lastChangeAt: now },
    });
    const kind = WATCHED_PAGE_KIND_LABELS[page.kind].toLowerCase();
    await notifyMembers(
      tx,
      organizationId,
      {
        kind: "competitor.page_changed",
        title: `${page.competitor.name} changed its ${kind} page`,
        body: `${diff.added.length} lines added, ${diff.removed.length} removed on ${page.url}`,
        link: `brands/${page.brandId}/competitors/changes/${change.id}`,
        sourceId: change.id,
      },
      { brandId: page.brandId },
    );
    return result("changed", status, { added: diff.added.length, removed: diff.removed.length, changeId: change.id });
  });

  // Best effort: the snapshot is recorded, so a pricing failure must not fail the check.
  if (page.kind === "pricing") {
    await extractSnapshotPricing(organizationId, snapshotId, jobRunId).catch((error: unknown) => {
      ctx.log.warn({ err: error, snapshotId }, "pricing extraction failed");
    });
  }
  if ((FACT_PAGE_KINDS as readonly string[]).includes(page.kind)) {
    await extractSnapshotFacts(organizationId, snapshotId, jobRunId).catch((error: unknown) => {
      ctx.log.warn({ err: error, snapshotId }, "feature extraction failed");
    });
  }
  return output;
});
