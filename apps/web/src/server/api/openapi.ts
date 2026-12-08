import "server-only";
import { createBrandSchema } from "@acknowleg/domain/brands";
import { createPromptSchema } from "@acknowleg/domain/prompts";
import { API_SCOPES } from "@acknowleg/tenancy";
import { z } from "zod";

/**
 * API-02 OpenAPI 3.1 description of /api/v1, built from the same Zod schemas the services
 * validate with. Every documented path must exist as a route (contract test in tests).
 */
const uuid = { type: "string", format: "uuid" } as const;
const orgId = { name: "orgId", in: "path", required: true, schema: uuid } as const;
const brandId = { name: "brandId", in: "path", required: true, schema: uuid } as const;
const days = (values: number[], fallback: number) =>
  ({
    name: "days",
    in: "query",
    required: false,
    schema: { type: "integer", enum: values, default: fallback },
  }) as const;
const envelope = { type: "object", properties: { data: {} }, required: ["data"] } as const;
const errors = {
  "401": { $ref: "#/components/responses/Error" },
  "403": { $ref: "#/components/responses/Error" },
  "404": { $ref: "#/components/responses/Error" },
  "422": { $ref: "#/components/responses/Error" },
  "429": { $ref: "#/components/responses/Error" },
};
const okResponse = (description: string) => ({
  "200": { description, content: { "application/json": { schema: envelope } } },
  ...errors,
});
const op = (summary: string, scope: string, extra: object = {}) => ({
  summary,
  description: `Requires scope \`${scope}\` (API keys) or the same permission (session).`,
  security: [{ apiKey: [] }],
  ...extra,
});
const body = (schema: z.ZodType) => ({
  required: true,
  content: { "application/json": { schema: z.toJSONSchema(schema, { io: "input" }) } },
});

export const DOCUMENTED_PATHS = [
  "/api/v1/orgs/{orgId}/brands",
  "/api/v1/orgs/{orgId}/brands/{brandId}",
  "/api/v1/orgs/{orgId}/brands/{brandId}/visibility",
  "/api/v1/orgs/{orgId}/brands/{brandId}/prompts",
  "/api/v1/orgs/{orgId}/brands/{brandId}/runs",
  "/api/v1/orgs/{orgId}/brands/{brandId}/shopping",
  "/api/v1/orgs/{orgId}/brands/{brandId}/revenue",
] as const;

export function openApiDocument(serverUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Acknowleg API",
      version: "1.0.0",
      description:
        "Organization-scoped REST API. Authenticate with `Authorization: Bearer agp_live_…` (create keys under Organization → API keys). A key acts as the member who created it, limited to its scopes. Responses use `{ data }` or `{ error: { code, message, requestId } }`. Limits per key per minute: read 120, write 30, trigger 10 (RateLimit-* headers). The MCP server is at /api/mcp with the same keys.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        apiKey: { type: "http", scheme: "bearer", description: `Scopes: ${API_SCOPES.join(", ")}` },
      },
      responses: {
        Error: {
          description: "Error envelope",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  error: {
                    type: "object",
                    properties: {
                      code: { type: "string" },
                      message: { type: "string" },
                      requestId: { type: "string" },
                    },
                    required: ["code", "message", "requestId"],
                  },
                },
              },
            },
          },
        },
      },
    },
    paths: {
      "/api/v1/orgs/{orgId}/brands": {
        parameters: [orgId],
        get: op("List brands", "brand:read", { responses: okResponse("Brands") }),
        post: op("Create a brand", "brand:write (session only)", {
          requestBody: body(createBrandSchema),
          responses: okResponse("Brand"),
        }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}": {
        parameters: [orgId, brandId],
        get: op("Get a brand", "brand:read", { responses: okResponse("Brand") }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}/visibility": {
        parameters: [orgId, brandId],
        get: op("Brand visibility in AI answers", "visibility:read", {
          parameters: [days([7, 30, 90], 30)],
          responses: okResponse("Visibility overview"),
        }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}/prompts": {
        parameters: [orgId, brandId],
        get: op("List tracked prompts", "brand:read", { responses: okResponse("Prompts") }),
        post: op("Track a prompt", "prompt:write", {
          requestBody: body(createPromptSchema),
          responses: okResponse("Prompt"),
        }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}/runs": {
        parameters: [orgId, brandId],
        get: op("Recent prompt runs and their status", "visibility:read", { responses: okResponse("Runs") }),
        post: op("Run every active prompt now (202)", "visibility:run", { responses: okResponse("Queued runs") }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}/shopping": {
        parameters: [orgId, brandId],
        get: op("Products in AI answers, price accuracy, listing health", "visibility:read", {
          parameters: [days([30, 90], 30)],
          responses: okResponse("Shopping"),
        }),
      },
      "/api/v1/orgs/{orgId}/brands/{brandId}/revenue": {
        parameters: [orgId, brandId],
        get: op("AI-attributed funnel by class", "revenue:read", {
          parameters: [days([30, 90, 365], 90)],
          responses: okResponse("Revenue"),
        }),
      },
    } satisfies Record<(typeof DOCUMENTED_PATHS)[number], object>,
  };
}
