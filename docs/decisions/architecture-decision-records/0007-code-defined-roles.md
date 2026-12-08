# ADR 0007 — Code-defined roles and permissions

**Status:** Accepted · 2026-11-29

## Decision
Roles `owner`, `admin`, `member` and `viewer` are stored on the membership. Each maps to a set of permission strings (`brand:write`, `member:manage`, …) defined in `packages/tenancy/src/permissions.ts`.
Services check a **permission**, never a role name, so custom roles (database-defined permission sets, an enterprise feature) can be added without touching call sites.

Invariants enforced in the domain layer:
- An organization always has at least one owner.
- Only owners can grant or revoke `owner`.
- A user cannot change their own role.
