# Contributing

## Principles

- **Minimum unnecessary code, maximum clarity.** Prefer clear code over clever code.
- **Tenant safety first.** Every customer-owned row has `organization_id`, an RLS policy, and is accessed via `withTenant`. See [tenant-isolation.md](docs/database/tenant-isolation.md).
- **Honest data.** No fictional metrics. Label provenance (measured / licensed / customer-supplied / public / model-estimate) and collection method ([ADR 0009](docs/decisions/architecture-decision-records/0009-answer-engine-adapters.md)). Demo data must be labelled DEMO and isolated.
- **Long work runs in workers**, never inside a web request.

## Where code goes

| Concern                                          | Location                                                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Business rules, validation, authorization checks | `packages/domain/src/<module>/` (`*.schema.ts`, `*.service.ts`, `*.repository.ts`)                         |
| Database access                                  | Repositories only, receiving a `Tx` from `withTenant` / `withUser`                                         |
| HTTP API                                         | `apps/web/src/app/api/v1/**/route.ts`: thin; `handleOrgRequest` + a service call                           |
| UI mutations                                     | `apps/web/src/modules/<module>/actions.ts`: server actions that re-resolve the tenant, then call a service |
| UI components                                    | `apps/web/src/modules/<module>/components/`; shared primitives in `apps/web/src/shared/`                   |
| Background work                                  | A `defineJob` in the domain module + a handler registered in `packages/domain/src/jobs.ts`                 |

Dependency direction: `apps → domain → (jobs, tenancy, storage, http) → db → core`. Never import from `apps/*` in a package.

## Code rules

- TypeScript strict; no `any`; avoid type assertions (validate with Zod instead).
- Files: aim for 50–150 lines; review at ~300 (ESLint warns); split above 400 only for a documented reason. Do not split coherent functions just to hit a number.
- Components ~150 lines max; no data access or business logic in components.
- Services check a **permission** (`assertPermission`), never a role name.
- Expected failures are `AppError`s (`notFound`, `forbidden`, `conflict`, `validationFailed`). Cross-tenant ids return `NOT_FOUND`.
- No `console.*` (use `createLogger`), no TODOs for critical functionality, no unused code.
- New dependency → explain the problem, alternatives, cost/licensing and operational impact in the PR (an ADR for major ones).
- External provider APIs: consult current official documentation before implementing; never guess endpoints.

## Database changes

1. Edit `packages/db/prisma/schema/<area>.prisma`.
2. `pnpm db:migrate:dev --name <change>`; add RLS + grants by hand for new tenant tables.
3. Extend `tests/tenant-isolation/` for every new tenant table.
4. No destructive changes without an expand/contract plan.

## Definition of done

`pnpm check` passes (typecheck, lint, unit, integration, build) and `pnpm test:e2e` passes for user-facing changes. Docs updated: the module PRD status, `docs/project-status.md`, `CHANGELOG.md`, and an ADR for any meaningful decision. Never claim a test passed without running it.

## Commits

Small, focused commits with imperative subjects (`Add brand domain normalization`). Do not commit `.env` or secrets.
