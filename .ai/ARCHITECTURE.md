# EduCore — Architecture Map

Last reviewed: 2026-12-25. This is a working map, not a substitute for inspecting current code and migrations.

## Main layers
- `src/features/`: feature-oriented frontend UI and client-side orchestration.
- `src/features/academic/`: academic operations including sections, enrollment, progression, and rollover workflows.
- `src/features/grading/`: grading configuration, calculation, and grading UI/domain logic.
- `server/`: trusted server-side operations and workflows; validate real user identity and authorization here.
- `supabase/migrations/`: ordered PostgreSQL schema, constraints, functions, grants, and RLS policy history.
- `supabase/tests/`: database-level assertions and migration/workflow tests.
- `tests/`: application unit and integration tests.
- `.github/workflows/`: CI and explicitly invoked non-production database workflows.

## Security and trust boundaries
1. Browser input is untrusted. UI visibility is not authorization.
2. Server operations must authenticate the caller and use caller-scoped/RLS-scoped reads where appropriate.
3. Service-role credentials remain server-side and must never be exposed to the browser.
4. Database functions/RLS must independently enforce tenant boundaries and high-risk transitions.
5. Grade evidence and published results require snapshot integrity and auditability.
6. Client local storage must not become a production identity or authoritative student-record store.

## Change guidance
Inspect the actual current implementation before relying on this map. When a change crosses frontend, server, SQL, or RLS boundaries, document the full data flow and tests for each boundary. Migrations are append-only; never rewrite an applied migration to change live behavior.
