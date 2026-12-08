# ADR 0006 — Better Auth for identity; own organization and membership tables

**Status:** Accepted · 2026-11-29

## Decision
Use Better Auth (1.7.x) for users, sessions, accounts and verification tokens: email and password now; OAuth, email verification, 2FA and SSO plugins later.
Sessions are database-backed and carried in HTTP-only cookies.
Organizations, memberships, roles and (later) agency/client relationships are **our own tables** with RLS, not the Better Auth organization plugin. Tenancy is the core security boundary and must follow ADR 0005.

## Alternatives
- Auth.js — weaker credentials support, slower release cadence.
- Hosted identity (Clerk, WorkOS, Auth0) — fast to adopt, but per-MAU cost and identity data outside our database. WorkOS remains an option for enterprise SSO/SCIM.
- Hand-rolled sessions — avoidable security risk.
