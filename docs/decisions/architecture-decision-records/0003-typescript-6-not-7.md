# ADR 0003 — TypeScript 6.0 (not 7.x)

**Status:** Accepted · 2026-11-29

## Context
`typescript@latest` is 7.0.2 (native Go compiler). `typescript-eslint@8.74` declares a peer range of `typescript >=4.8.4 <6.1.0`; type-aware lint rules depend on the JavaScript compiler API.

## Decision
Pin `typescript@~6.0.3` with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride` and `verbatimModuleSyntax`.

## Revisit when
typescript-eslint and Next.js officially support TS 7. The upgrade should be a version bump plus fixes for any new diagnostics.
