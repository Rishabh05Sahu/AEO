/**
 * Integration-test helpers. They connect with the OWNER role (bypasses RLS) to seed and
 * reset data; code under test must always use the runtime role via getDb().
 * Never import this module from application code.
 */
import { createDatabase, type Database } from "../client";
import type { MembershipRole } from "../generated/prisma/enums";

let ownerDb: Database | undefined;

export function getOwnerDb(): Database {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not configured");
  ownerDb ??= createDatabase(url);
  return ownerDb;
}

const TABLES = [
  "ad_platform_connections",
  "assistant_conversations",
  "leads",
  "billing_events",
  "billing_accounts",
  "idempotency_records",
  "webhook_deliveries",
  "webhook_endpoints",
  "api_keys",
  "product_mentions",
  "crm_connections",
  "attribution_facts",
  "revenue_deals",
  "revenue_contacts",
  "crm_imports",
  "tracked_sessions",
  "tracked_visitors",
  "tracking_sites",
  "notification_preferences",
  "prompt_suggestions",
  "website_pages",
  "answer_sentiments",
  "prompt_embeddings",
  "competitor_suggestions",
  "store_orders",
  "catalog_products",
  "ad_change_requests",
  "ad_campaign_days",
  "ad_imports",
  "ad_accounts",
  "sheet_runs",
  "sheet_cells",
  "sheet_rows",
  "sheet_columns",
  "sheets",
  "skill_versions",
  "skills",
  "approval_requests",
  "workflow_steps",
  "workflow_runs",
  "workflow_versions",
  "workflows",
  "analyst_messages",
  "analyst_conversations",
  "project_activities",
  "project_comments",
  "project_metrics",
  "project_tasks",
  "opportunities",
  "projects",
  "content_publications",
  "cms_connections",
  "content_reviews",
  "content_versions",
  "content_documents",
  "fact_issues",
  "claim_findings",
  "claim_checks",
  "brand_claims",
  "ai_referrals",
  "crawler_paths",
  "crawler_days",
  "log_imports",
  "battlecards",
  "feature_group_members",
  "feature_groups",
  "feature_embeddings",
  "fact_changes",
  "page_facts",
  "fact_extractions",
  "answer_entities",
  "answer_entity_scans",
  "pricing_changes",
  "pricing_plans",
  "pricing_extractions",
  "competitor_page_changes",
  "competitor_page_snapshots",
  "competitor_pages",
  "notifications",
  "answer_changes",
  "invitations",
  "monitoring_schedules",
  "inventory_schedules",
  "citations",
  "brand_mentions",
  "answer_snapshots",
  "prompt_runs",
  "prompts",
  "prompt_topics",
  "competitors",
  "usage_events",
  "entitlements",
  "audit_logs",
  "job_runs",
  "brands",
  "memberships",
  "organizations",
  "verifications",
  "accounts",
  "sessions",
  "users",
];

export async function resetDatabase(): Promise<void> {
  await getOwnerDb().$executeRawUnsafe(`TRUNCATE ${TABLES.join(", ")} CASCADE`);
}

let sequence = 0;
const unique = () => `${Date.now().toString(36)}${(sequence++).toString(36)}`;

export async function seedUser(name = "Test User") {
  return getOwnerDb().user.create({ data: { name, email: `user-${unique()}@example.test` } });
}

export async function seedOrganization(ownerUserId: string, name = "Test Org") {
  return getOwnerDb().organization.create({
    data: {
      name,
      slug: `org-${unique()}`,
      memberships: { create: { userId: ownerUserId, role: "owner" } },
    },
  });
}

export async function seedMembership(organizationId: string, userId: string, role: MembershipRole) {
  return getOwnerDb().membership.create({ data: { organizationId, userId, role } });
}

export async function seedBrand(organizationId: string, domain: string) {
  return getOwnerDb().brand.create({ data: { organizationId, name: domain, domain } });
}
