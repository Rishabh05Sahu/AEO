import { validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import type { MetricDefinition } from "./detect/types";
import { measureMetric, MIN_MEASURED_ANSWERS, RESULT_WINDOW_DAYS } from "./measure";
import { metricInputSchema } from "./opportunities.schema";

async function labelFor(tx: Tx, brandId: string, metric: MetricDefinition): Promise<string> {
  switch (metric.kind) {
    case "brand_mention_rate":
      return "Brand mention rate";
    case "prompt_mention_rate": {
      const prompt = await tx.prompt.findFirst({ where: { id: metric.promptId, brandId }, select: { text: true } });
      if (!prompt) throw validationFailed("Unknown prompt");
      return `Mention rate for “${prompt.text}”`;
    }
    case "competitor_mention_rate": {
      const competitor = await tx.competitor.findFirst({
        where: { id: metric.competitorId, brandId },
        select: { name: true },
      });
      if (!competitor) throw validationFailed("Unknown competitor");
      return `${competitor.name} mention rate`;
    }
    case "domain_citation_rate":
      if (!metric.domain) throw validationFailed("Enter a domain");
      return `Answers citing ${metric.domain}`;
  }
}

/**
 * AGT-19/24: tracks a metric for a project, measuring its baseline now (last 14 days of answers).
 * Results are later measured with exactly the same definition and window length.
 */
export async function trackMetric(
  tx: Tx,
  ctx: TenantContext,
  brand: { id: string; domain: string },
  projectId: string,
  metric: MetricDefinition,
) {
  const label = await labelFor(tx, brand.id, metric);
  const now = new Date();
  const baseline = await measureMetric(tx, brand.id, metric, now);
  const created = await tx.projectMetric.create({
    data: {
      organizationId: ctx.organizationId,
      projectId,
      kind: metric.kind,
      promptId: metric.promptId ?? null,
      competitorId: metric.competitorId ?? null,
      domain: metric.domain ?? null,
      label,
      windowDays: RESULT_WINDOW_DAYS,
      baselineValue: baseline.value,
      baselineAnswers: baseline.answers,
      baselineAt: now,
    },
  });
  await tx.projectActivity.create({
    data: {
      organizationId: ctx.organizationId,
      projectId,
      actorId: ctx.userId,
      action: "metric_tracked",
      detail: label,
    },
  });
  return created;
}

export async function addProjectMetric(ctx: TenantContext, brandId: string, projectId: string, input: unknown) {
  assertPermission(ctx, "project:write");
  const data = parseInput(metricInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const project = await tx.project.findFirst({ where: { id: projectId, brandId } });
    if (!project) throw validationFailed("Unknown project");
    return trackMetric(tx, ctx, brand, project.id, data);
  });
}

/** Baseline vs now for each tracked metric, with the answer counts behind both. */
export async function measureResults(
  tx: Tx,
  brandId: string,
  metrics: {
    id: string;
    kind: string;
    promptId: string | null;
    competitorId: string | null;
    domain: string | null;
    label: string;
    windowDays: number;
    baselineValue: number | null;
    baselineAnswers: number;
    baselineAt: Date;
  }[],
) {
  const now = new Date();
  return Promise.all(
    metrics.map(async (m) => {
      const definition = {
        kind: m.kind,
        promptId: m.promptId ?? undefined,
        competitorId: m.competitorId ?? undefined,
        domain: m.domain ?? undefined,
      } as MetricDefinition;
      const current = await measureMetric(tx, brandId, definition, now, m.windowDays);
      const comparable =
        m.baselineValue !== null &&
        current.value !== null &&
        m.baselineAnswers >= MIN_MEASURED_ANSWERS &&
        current.answers >= MIN_MEASURED_ANSWERS;
      return {
        ...m,
        currentValue: current.value,
        currentAnswers: current.answers,
        change: comparable ? Math.round((current.value! - m.baselineValue!) * 1000) / 1000 : null,
      };
    }),
  );
}
