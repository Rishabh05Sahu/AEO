# Authorization

Related: [ADR 0007](../decisions/architecture-decision-records/0007-code-defined-roles.md), [security-model.md](security-model.md). Source of truth in code: `packages/tenancy/src/permissions.ts`.

## 1. Model

- A **membership** links a user to an organization with one role.
- A **role** maps to a set of **permissions** (`<resource>:<action>`).
- Services check permissions with `assertPermission(ctx, "brand:write")`. They never compare role names.
- Permission checks happen in the domain service, so the UI, the REST API, workers, the MCP server and API keys all get identical enforcement.
- API keys (Phase 10) carry a permission subset that must be a subset of the creating member's permissions at creation time.

## 2. Phase 1 matrix

| Permission | owner | admin | member | viewer |
| --- | :-: | :-: | :-: | :-: |
| `org:read` | ✓ | ✓ | ✓ | ✓ |
| `org:update` | ✓ | ✓ | | |
| `org:delete` | ✓ | | | |
| `member:read` | ✓ | ✓ | ✓ | ✓ |
| `member:manage` | ✓ | ✓ | | |
| `brand:read` | ✓ | ✓ | ✓ | ✓ |
| `brand:write` | ✓ | ✓ | ✓ | |
| `job:read` | ✓ | ✓ | ✓ | ✓ |
| `audit:read` | ✓ | ✓ | | |

### Invariants (domain-enforced, beyond the matrix)
- Only an **owner** can grant or revoke the `owner` role. An admin with `member:manage` can manage only `admin`, `member` and `viewer` roles.
- An organization must always have **at least one owner**. Demoting or removing the last owner fails with `CONFLICT`.
- A user cannot change their own role. They can leave the organization, but not as the last owner.
- `org:delete` requires re-authentication (planned) and starts the delayed deletion flow ([data-retention](../database/data-retention.md#4-deletion)).

## 3. Planned permissions by module

| Module | Permissions |
| --- | --- |
| A/B Visibility & prompts | `prompt:read`, `prompt:write`, `monitoring:run`, `visibility:read` |
| C Competitors | `competitor:read`, `competitor:write` |
| D Agent analytics | `crawler:read`, `crawler:configure` |
| E Pages | `page:read`, `page:write`, `crawl:run` |
| F FactCheck | `claim:read`, `claim:write`, `claim:approve`, `factcheck:read` |
| G Shopping | `product:read`, `product:write` |
| H Content | `content:read`, `content:write`, `content:approve`, `content:publish` |
| I Agents & projects | `project:read`, `project:write`, `agent:read`, `agent:write`, `agent:run`, `approval:decide` |
| J Sheets & skills | `sheet:read`, `sheet:write`, `skill:read`, `skill:write` |
| K Advertising & revenue | `ads:read`, `ads:write` (campaign changes), `revenue:read` |
| L Platform | `integration:read`, `integration:manage`, `apikey:manage`, `audit:read`, `billing:manage`, `org:export` |

Default role mapping for new permissions:
- `viewer` gets `*:read`.
- `member` adds `*:write`, `*:run` and `content:approve` (configurable).
- `admin` adds `*:manage`, `*:configure`, `content:publish`, `ads:write`, `approval:decide`, `audit:read` and `org:export`.
- `owner` adds `billing:manage` and `org:delete`.

## 4. Custom roles and agencies (Phase 11)

- Custom roles are stored as `roles` + `role_permissions` per organization, limited to known permission strings. The built-in roles stay immutable.
- Agency access uses `organization_links` (agency org → client org) with a granted role. Agency staff get a derived membership in the client org, which appears in the client's member list and audit log. They never get implicit access.

## 5. Testing requirements

- A unit test per permission function and invariant.
- Integration tests for each mutating service: viewer is denied, member is allowed per the matrix, and the cross-org call returns `NOT_FOUND`.
- An e2e test checking that a viewer cannot perform writes through the UI or the API.
