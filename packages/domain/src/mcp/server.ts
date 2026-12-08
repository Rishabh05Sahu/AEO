import { isAppError } from "@acknowleg/core";
import type { TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { MCP_TOOLS, type McpDeps } from "./tools";

/**
 * Stateless MCP server over Streamable HTTP (single JSON-RPC message per POST, JSON response).
 * Supports initialize, ping, tools/list and tools/call. No sessions or server-sent streams.
 */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const SERVER_INFO = { name: "acknowleg", title: "Acknowleg", version: "0.1.0" };

const message = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

type JsonRpcId = string | number | null;
const result = (id: JsonRpcId, value: unknown) => ({ jsonrpc: "2.0" as const, id, result: value });
const error = (id: JsonRpcId, code: number, text: string) => ({
  jsonrpc: "2.0" as const,
  id,
  error: { code, message: text },
});

export function listTools() {
  return MCP_TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input, { io: "input" }),
    annotations: { readOnlyHint: t.readOnly, destructiveHint: false, openWorldHint: false },
  }));
}

async function callTool(ctx: TenantContext, deps: McpDeps, params: Record<string, unknown> | undefined) {
  const tool = MCP_TOOLS.find((t) => t.name === params?.name);
  if (!tool) return null;
  const parsed = tool.input.safeParse(params?.arguments ?? {});
  if (!parsed.success) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`,
        },
      ],
    };
  }
  try {
    // The union of tool types cannot narrow `run`'s input; each tool validated its own input above.
    const data = await (tool.run as (c: TenantContext, i: unknown, d: McpDeps) => Promise<unknown>)(
      ctx,
      parsed.data,
      deps,
    );
    const json = JSON.parse(JSON.stringify(data)) as unknown;
    return {
      content: [{ type: "text", text: JSON.stringify(json) }],
      structuredContent: Array.isArray(json) ? { items: json } : json,
    };
  } catch (e) {
    if (isAppError(e) && e.code !== "INTERNAL")
      return { isError: true, content: [{ type: "text", text: `${e.code}: ${e.message}` }] };
    throw e;
  }
}

/** Handles one JSON-RPC message; returns null for notifications (the transport answers 202). */
export async function handleMcpMessage(ctx: TenantContext, body: unknown, deps: McpDeps) {
  const parsed = message.safeParse(body);
  if (!parsed.success) return error(null, -32600, "Invalid JSON-RPC request");
  const { id, method, params } = parsed.data;
  if (id === undefined) return null;
  switch (method) {
    case "initialize": {
      const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
      const version = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : MCP_PROTOCOL_VERSIONS[0];
      return result(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: `Organization "${ctx.organizationName}". Start with list_brands; every number comes from collected AI answers or connected data, with its method stated.`,
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: listTools() });
    case "tools/call": {
      const outcome = await callTool(ctx, deps, params);
      return outcome ? result(id, outcome) : error(id, -32602, `Unknown tool: ${String(params?.name)}`);
    }
    default:
      return error(id, -32601, `Method not found: ${method}`);
  }
}
