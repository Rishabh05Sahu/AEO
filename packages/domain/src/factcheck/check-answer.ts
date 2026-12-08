import { CLAIM_CHECKER_VERSION, getClaimChecker, type ClaimChecker } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { tenantKey } from "@acknowleg/storage";
import { meteredModelCall } from "../competitors/model-call";
import { recordIssues } from "./record-issues";
import { verifyJudgements } from "./verify-judgements";

export type CheckOutcome =
  | { status: "checked"; findings: number; dropped: number; contradictions: number }
  | {
      status:
        "already_checked" | "no_claims" | "brand_not_mentioned" | "not_configured" | "budget_exhausted" | "missing";
    };

/**
 * Checks one stored answer's statements about the brand against the brand's active claims;
 * verified contradictions become (or repeat) issues. Each answer is checked once; a failed check
 * is recorded and can be retried.
 */
export async function checkSnapshotClaims(
  organizationId: string,
  snapshotId: string,
  jobRunId: string,
  checker: ClaimChecker | null = getClaimChecker(),
): Promise<CheckOutcome> {
  const loaded = await withTenant(organizationId, async (tx) => {
    const snapshot = await tx.answerSnapshot.findFirst({
      where: { id: snapshotId, organizationId },
      select: {
        id: true,
        brandId: true,
        answerText: true,
        claimCheck: { select: { status: true } },
        mentions: { where: { competitorId: null }, select: { id: true } },
        brand: { select: { name: true, aliases: true, competitors: { select: { name: true, aliases: true } } } },
      },
    });
    if (!snapshot) return null;
    const claims = await tx.brandClaim.findMany({ where: { brandId: snapshot.brandId, isActive: true } });
    return { snapshot, claims };
  });
  if (!loaded) return { status: "missing" };
  const { snapshot, claims } = loaded;
  if (snapshot.claimCheck && snapshot.claimCheck.status !== "failed") return { status: "already_checked" };
  if (claims.length === 0) return { status: "no_claims" };
  if (snapshot.mentions.length === 0) return { status: "brand_not_mentioned" };
  if (!checker) return { status: "not_configured" };

  const base = { organizationId, brandId: snapshot.brandId, snapshotId, checkerVersion: CLAIM_CHECKER_VERSION };
  const refs = claims.map((c, i) => ({ id: `C${i + 1}`, claim: c }));
  let raw;
  let verified;
  try {
    raw = await meteredModelCall({
      organizationId,
      jobRunId,
      storageKey: tenantKey(organizationId, "claims", `${snapshotId}.json`),
      call: () =>
        checker.check({
          brandName: snapshot.brand.name,
          answerText: snapshot.answerText,
          claims: refs.map(({ id, claim }) => ({ id, type: claim.type, text: claim.text })),
        }),
      usage: (r) => checker.parse(r).usage,
    });
    if (!raw) return { status: "budget_exhausted" };
    verified = verifyJudgements(
      snapshot.answerText,
      {
        names: [snapshot.brand.name, ...snapshot.brand.aliases],
        competitorNames: snapshot.brand.competitors.map((c) => [c.name, ...c.aliases]),
      },
      new Map(refs.map(({ id, claim }) => [id, { type: claim.type, text: claim.text }])),
      checker.parse(raw).judgements,
    );
  } catch (error) {
    const row = {
      status: "failed",
      findings: 0,
      dropped: 0,
      errorMessage: String(error instanceof Error ? error.message : error).slice(0, 500),
      engine: checker.engine,
      model: "unknown",
    };
    await withTenant(organizationId, (tx) =>
      tx.claimCheck.upsert({ where: { snapshotId }, create: { ...base, ...row }, update: row }),
    );
    throw error;
  }

  const byRef = new Map(refs.map(({ id, claim }) => [id, claim]));
  const findings = verified.findings.map((f) => ({ ...f, claim: byRef.get(f.claimId)! }));
  const contradictions = await withTenant(organizationId, async (tx) => {
    const row = {
      status: "checked",
      findings: findings.length,
      dropped: verified.dropped,
      errorMessage: null,
      engine: raw.engine,
      model: raw.model,
    };
    await tx.claimCheck.upsert({ where: { snapshotId }, create: { ...base, ...row }, update: row });
    await tx.claimFinding.createMany({
      data: findings.map((f) => ({
        organizationId,
        brandId: snapshot.brandId,
        snapshotId,
        claimId: f.claim.id,
        verdict: f.verdict,
        excerpt: f.excerpt,
      })),
    });
    return recordIssues(
      tx,
      { organizationId, brandId: snapshot.brandId, snapshotId, brandName: snapshot.brand.name },
      findings.filter((f) => f.verdict === "contradicts"),
    );
  });
  return { status: "checked", findings: findings.length, dropped: verified.dropped, contradictions };
}
