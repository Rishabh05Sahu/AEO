# Data Retention, Export and Deletion

Status: policy defined. Enforcement jobs arrive with the tables they govern; Phase 1 has no automated purging yet.

## 1. Retention classes

| Class | Examples | Default retention | Configurable per org |
| --- | --- | --- | --- |
| `account` | users, organizations, memberships, brands, settings | Life of the account | No |
| `normalized_history` | answer snapshots (normalized), mentions, citations, rollups | 25 months | Yes (plan entitlement: 13–60 months) |
| `raw_payload` | raw provider JSON, page HTML, log batches in object storage | 90 days | Yes (30–365 days) |
| `event_stream` | crawler events, attribution events, usage events (detail) | 13 months detail; rollups keep `normalized_history` | Yes |
| `operational` | job_runs, sync_jobs | 90 days after completion | No |
| `security_audit` | audit_logs | 1 year minimum (enterprise: up to 7 years) | Extend only |
| `app_logs` | CloudWatch application logs | 30 days (staging 7) | No |
| `content` | documents, versions, comments | Life of the account; versions beyond the latest 100 are pruned | Yes |
| `credentials` | integration credentials | Until disconnected; deleted immediately on revoke | No |

Retention values are stored in an org-level settings/entitlements table, never hard-coded in business logic.

## 2. Enforcement

- **Partitioned tables:** detach and drop partitions older than the longest retention any org is entitled to. Per-org shorter retention is applied by batched deletes inside retained partitions (scheduled `retention.enforce` job).
- **Object storage:** keys are prefixed `raw/{orgId}/{yyyy}/{mm}/…`. S3 lifecycle rules handle the global maximum; per-org shorter TTL is applied by the retention job.
- **Rollups survive raw expiry.** The UI shows that the evidence has expired instead of breaking the link.

## 3. Export

- Owners/admins can request a full organization export (`org:export` permission). A job writes JSON/CSV per table and raw objects to a signed, time-limited S3 URL. The export is audited.
- Module-level CSV/JSON exports come from tables and the API, respecting user permissions.

## 4. Deletion

| Request | Behaviour |
| --- | --- |
| Delete a record | Hard or soft delete per [database-design](database-design.md#soft-delete) |
| Remove a member | The membership is deleted; the actor references in history become `SET NULL` where the user is fully deleted |
| Delete a user account | Sessions and accounts are deleted, along with memberships. Content authored by the user stays with the org (author shown as "Deleted user"). The user must not be the sole owner of an organization |
| Delete an organization | 1) Owner confirms, and the org is marked `deletion_scheduled_at` (default 14-day grace, restorable). 2) Integrations are revoked and credentials deleted immediately. 3) After the grace period, `org.purge` deletes tenant rows via FK cascade in batches and deletes `raw/{orgId}/…` objects. 4) A minimal tombstone audit record is kept (org id, deletion time, actor) |

Backups: RDS automated backups (35 days) may still contain purged data until they expire. This is documented in customer-facing terms.
