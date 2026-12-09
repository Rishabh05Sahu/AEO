import type { MembershipRole } from "@statwide/db";

/**
 * Permission catalogue. Services check permissions, never role names (ADR 0007).
 * Add module permissions here as modules are implemented.
 */
export const PERMISSIONS = [
  "org:read",
  "org:update",
  "org:delete",
  /** Download everything stored for the organization (owners only). */
  "org:export",
  "member:read",
  "member:manage",
  "brand:read",
  "brand:write",
  "prompt:write",
  "visibility:read",
  "visibility:run",
  "usage:read",
  "job:read",
  "audit:read",
  "content:write",
  "content:approve",
  "content:publish",
  "integration:manage",
  "project:write",
  "analyst:use",
  "agent:write",
  "agent:run",
  "agent:approve",
  "skill:write",
  "sheet:write",
  "ads:write",
  "ads:approve",
  "revenue:read",
  /** A14: daily visibility and results as CSV for BI tools (needs both visibility and revenue access). */
  "export:read",
  "revenue:manage",
  "api_key:manage",
  "webhook:manage",
  /** A17: share a brand's report outside the organization by link, and set its white-label look. */
  "report:share",
  /** Change a lead's status (sales follow-up). */
  "lead:manage",
  /** Plans and payment: owners only (OWNER has every permission). */
  "billing:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEWER: readonly Permission[] = [
  "org:read",
  "member:read",
  "brand:read",
  "job:read",
  "visibility:read",
  "usage:read",
];
const MEMBER: readonly Permission[] = [
  ...VIEWER,
  "brand:write",
  "prompt:write",
  "visibility:run",
  "content:write",
  "project:write",
  "analyst:use",
  "agent:write",
  "agent:run",
  "skill:write",
  "sheet:write",
  "ads:write",
  "revenue:read",
  "export:read",
  "lead:manage",
];
/**
 * Approving and publishing content, holding CMS credentials, and handling customer data (tracking
 * setup, CRM imports) are admin decisions.
 */
const ADMIN: readonly Permission[] = [
  ...MEMBER,
  "org:update",
  "member:manage",
  "audit:read",
  "content:approve",
  "content:publish",
  "integration:manage",
  "agent:approve",
  "ads:approve",
  "revenue:manage",
  "api_key:manage",
  "webhook:manage",
  "report:share",
];
const OWNER: readonly Permission[] = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<MembershipRole, ReadonlySet<Permission>> = {
  owner: new Set(OWNER),
  admin: new Set(ADMIN),
  member: new Set(MEMBER),
  viewer: new Set(VIEWER),
};

/** Roles ordered from most to least privileged; used for invariants such as owner management. */
export const ROLE_RANK: Record<MembershipRole, number> = { owner: 4, admin: 3, member: 2, viewer: 1 };

export function roleHasPermission(role: MembershipRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

/**
 * Permissions an API key may carry. Managing members, keys, billing, CMS credentials and customer
 * data imports stays in the app (session only).
 */
export const API_SCOPES = [
  "brand:read",
  "visibility:read",
  "visibility:run",
  "prompt:write",
  "revenue:read",
  "job:read",
  "export:read",
] as const satisfies readonly Permission[];
export type ApiScope = (typeof API_SCOPES)[number];
