import type { estimateColumnRun, getSheet } from "@acknowleg/domain/sheets";
import { cancelRunAction, runColumnAction } from "@/modules/sheets/actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";

type Sheet = Awaited<ReturnType<typeof getSheet>>;

interface AiColumnPanelProps {
  orgSlug: string;
  brandId: string;
  sheet: Sheet;
  column: Sheet["columns"][number];
  estimate: Awaited<ReturnType<typeof estimateColumnRun>>;
  canRun: boolean;
}

/** One AI column: what it computes, per-status counts, the cost estimate and its latest run. */
export function AiColumnPanel({ orgSlug, brandId, sheet, column, estimate, canRun }: AiColumnPanelProps) {
  const counts = Object.fromEntries(
    sheet.stats.filter((s) => s.columnId === column.id).map((s) => [s.status, s.count]),
  );
  const run = sheet.runs.find((r) => r.columnId === column.id);
  const active = run && (run.status === "queued" || run.status === "running");
  const skill = sheet.skills.find((s) => s.id === column.skillId);
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm" aria-label={`AI column ${column.name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{column.name}</span>
        <span className="text-muted-foreground">from {column.inputKeys.join(", ")}</span>
        {skill ? <Badge variant="outline">skill: {skill.name}</Badge> : null}
      </div>
      <p className="text-muted-foreground">“{column.instruction}”</p>
      <p>
        {["done", "failed", "skipped", "pending"].map((s) => `${counts[s] ?? 0} ${s}`).join(" · ")}
        {run
          ? ` · last run ${run.status}${run.haltReason ? ` (${run.haltReason})` : ""}: ${run.done} done, ${run.failed} failed, ${run.skipped} skipped of ${run.total}`
          : ""}
      </p>
      {canRun ? (
        <div className="flex flex-wrap items-center gap-2">
          {active ? (
            <ActionButton
              size="sm"
              variant="outline"
              action={cancelRunAction.bind(null, orgSlug, brandId, sheet.sheet.id, run.id)}
            >
              Cancel run
            </ActionButton>
          ) : estimate.rows > 0 ? (
            <ActionButton size="sm" action={runColumnAction.bind(null, orgSlug, brandId, sheet.sheet.id, column.id)}>
              Compute {estimate.rows} rows
            </ActionButton>
          ) : null}
          <span className="text-xs text-muted-foreground">
            {estimate.rows
              ? `Uses ${estimate.calls} AI calls (${estimate.remainingCalls} left this month${estimate.calls > estimate.remainingCalls ? "; the run will stop when they run out" : ""}). ${estimate.unchanged} rows are up to date.`
              : "Every row is up to date."}
          </span>
        </div>
      ) : null}
    </div>
  );
}
