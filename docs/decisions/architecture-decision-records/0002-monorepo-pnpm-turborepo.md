# ADR 0002 — pnpm workspaces + Turborepo

**Status:** Accepted · 2026-11-29

## Decision
pnpm workspaces for dependency isolation (strict `node_modules`, no phantom dependencies) and Turborepo for cached `lint / typecheck / test / build` pipelines.
Internal packages (`@acknowleg/*`) are consumed as TypeScript source (`exports` → `src`). No per-package build step is needed: Next.js transpiles them via `transpilePackages`, workers run via `tsx`.

## Rules
- Create a package only when it has real functionality and a clear consumer or isolation reason.
- Dependency direction: `apps → domain → jobs / tenancy → db → core`. No package imports from `apps/*`. No cycles.

## Alternatives
Nx (heavier, more opinionated), npm workspaces (weaker isolation), single package (no boundary enforcement).
