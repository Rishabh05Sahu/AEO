import { describe, expect, it } from "vitest";
import { validateDefinition } from "./definition";
import { WORKFLOW_TEMPLATES } from "./templates";

const base = { version: 1, start: "a" };

describe("validateDefinition", () => {
  it("accepts the templates", () => {
    for (const template of Object.values(WORKFLOW_TEMPLATES))
      expect(validateDefinition(template.definition)).toMatchObject({ ok: true });
  });

  it("rejects tools and node types outside the allowlist (AGT-51)", () => {
    const unknownTool = validateDefinition({
      ...base,
      nodes: [{ id: "a", type: "tool", tool: "run_sql", next: null }],
    });
    expect(unknownTool).toMatchObject({ ok: false, problems: [expect.stringContaining("nodes.0.tool: Unknown tool")] });
    const unknownType = validateDefinition({
      ...base,
      nodes: [{ id: "a", type: "http_request", url: "http://169.254.169.254" }],
    });
    expect(unknownType.ok).toBe(false);
  });

  it("requires an approval before customer-facing nodes on every path", () => {
    const publish = {
      type: "publish_content",
      documentId: "0193a5d2-1a5b-7cc0-8a65-7f1d2a3b4c5d",
      connectionId: "0193a5d2-1a5b-7cc0-8a65-7f1d2a3b4c5e",
      mode: "publish",
      next: null,
    };
    const bypass = validateDefinition({
      ...base,
      nodes: [
        { id: "a", type: "condition", source: "a", op: ">", value: 0, then: "ok", else: "pub" },
        { id: "ok", type: "approval", title: "Approve?", next: "pub" },
        { id: "pub", ...publish },
      ],
    });
    expect(bypass).toEqual({
      ok: false,
      problems: ['"pub" (publish_content) needs an approval node before it on every path'],
    });
    const safe = validateDefinition({
      ...base,
      nodes: [
        { id: "a", type: "approval", title: "Approve?", next: "pub" },
        { id: "pub", ...publish },
      ],
    });
    expect(safe.ok).toBe(true);
  });

  it("rejects missing nodes, cycles, unreachable nodes and budgets above the ceilings", () => {
    expect(validateDefinition({ ...base, nodes: [{ id: "a", type: "notify", title: "Hello", next: "b" }] })).toEqual({
      ok: false,
      problems: ['Node "a" points to missing node "b"'],
    });
    const cycle = validateDefinition({
      ...base,
      nodes: [
        { id: "a", type: "notify", title: "Hello", next: "b" },
        { id: "b", type: "detect_opportunities", next: "a" },
        { id: "c", type: "detect_opportunities", next: null },
      ],
    });
    expect(cycle).toEqual({
      ok: false,
      problems: ['Cycle through "a" (loops are not supported)', 'Node "c" can never run'],
    });
    const budget = validateDefinition({
      ...base,
      limits: { maxSteps: 500 },
      nodes: [{ id: "a", type: "detect_opportunities" }],
    });
    expect(budget.ok).toBe(false);
  });
});
