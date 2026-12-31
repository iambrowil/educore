# G0 server/API authorization and automation review

**Status:** read-only source audit. No code, SQL, database, workflow, or deployment changes.
**Repository:** iambrowil/educore
**Ref:** feature/roster-persistence-foundation
**Date:** 2026-12-31

## Executive findings

The server has only two school-protected application endpoints in server.ts:
- POST /api/templates/inspect requires templates.manage.
- POST /api/reports/xlsx requires results.read_school.

The API uses a publishable/anon Supabase key plus the caller's Bearer JWT; it does not use a service-role key in the inspected server auth path. No server-side database RPC calls or Storage operations were found in the inspected server files.

**High-priority authorization mismatch:** membershipHasPermission returns true immediately when any membership role has is_platform_role=true. This grants every requested school permission to any active platform role, contrary to the approved no-super-admin school-RPC bypass and case-bound support-access model.

**License gap:** requireSchoolPermission verifies an active profile, active membership, active school, and role permission, but does not check school_licenses or an equivalent authoritative license gate.

**Environment-mode gap:** requireSchoolPermission bypasses all authentication and permission checks whenever isProduction is false. Confirm Render preview/staging environment variables ensure this bypass can never be exposed to untrusted users or real school data. The bypass is acceptable only for isolated synthetic local development.

## 1. Endpoint inventory

| Route | Middleware | Data behavior | Notes |
|---|---|---|---|
| GET /api/health | General API rate limit and no-store headers | Returns static service health | No school data. |
| GET /api/developer/status | General API rate limit | Reads developer session status | No Supabase school access. |
| POST /api/developer/setup | Developer rate limit; explicitly disabled in production | Claims first developer passcode in non-production | Must remain unavailable in public production. |
| POST /api/developer/unlock | Developer rate limit | Verifies developer passcode | Separate developer session; not a school permission grant. |
| POST /api/developer/lock | General API rate limit | Revokes local developer session | No school data. |
| POST /api/templates/inspect | requireSchoolPermission('templates.manage'), heavy rate limit/concurrency gate, one XLSX memory upload | Inspects workbook bytes in memory; no disk persistence | Legacy feature, not first-pilot dependency. |
| POST /api/reports/xlsx | requireSchoolPermission('results.read_school'), heavy rate limit/concurrency gate | Builds XLSX from request JSON | Review payload authorization and data provenance; permission gate does not prove each submitted record belongs to selected school. |
| /api/* unknown | JSON 404 | No handler | Good explicit fallback. |

The API applies general rate limiting, same-origin POST checks, no-store headers, baseline response headers, and safe error responses. These controls do not replace authentication, authorization, license gating, or payload-level school validation.

## 2. Server authentication findings

### Positive controls
- Production startup fails closed if Supabase URL and publishable/anon key are not configured.
- Production school endpoints require a Bearer token and syntactically valid school UUID.
- Supabase auth.getUser(token) validates the JWT.
- The API uses the caller JWT on a user-scoped Supabase client for profile and membership reads.
- It requires active profile, active membership, effective membership dates, and active school status.
- It checks active/effective membership roles and active role definitions.
- No service-role credential is used in this middleware.
- Server code inspected contains no direct RPC invocation or Storage access.

### Finding A — platform-role universal permission bypass (HIGH)
File: server/auth.ts, function membershipHasPermission.

Current logic: if (role.is_platform_role) return true;

Consequences:
- A platform role with any active membership role record passes any requested permission code.
- It can satisfy templates.manage and results.read_school without those school permissions being explicitly granted.
- This conflicts with approved governance: no super-admin bypass for school RPCs; support is case-bound, scoped, time-limited, audited, and read-only.
- This behavior is broader than merely recognizing a platform operator identity.

Required direction:
- Remove platform-role-as-universal-permission semantics.
- Platform support must use a separate support-case authorization mechanism, not normal school permission checks.
- Ensure platform identities cannot acquire ordinary school capabilities by role flags alone.
- Add negative tests proving a platform operator without a school membership/capability is denied both endpoints.

### Finding B — no central school license gate (HIGH)
File: server/auth.ts, function requireSchoolPermission.

Current checks cover school status but no license status. Approved policy requires suspension/revocation to block DB, Storage, and API while preserving data.

Required direction:
- Add a central authoritative license gate used by API middleware and database/RPC/Storage policy helpers.
- Define exact active/suspended/revoked semantics consistently.
- Fail closed if license state cannot be read.
- Include tests for active, suspended, revoked, missing, and unavailable license state.
- Do not rely on frontend route hiding.

### Finding C — non-production auth bypass (HIGH if exposed)
File: server/auth.ts, function requireSchoolPermission.

Current logic allows all requests through when isProduction=false. The comment says this is for local synthetic preview, but the behavior is unconditional for every non-production server environment.

Required direction:
- Confirm actual Render preview NODE_ENV and whether the preview is publicly reachable.
- Prefer an explicit local-only synthetic-mode flag, disabled by default and rejected when real Supabase credentials/data are configured.
- Never let a public staging/preview deployment bypass school authorization.
- Keep this audit read-only; no environment changes made.

### Finding D — report payload school/data binding (MEDIUM)
File: server.ts, POST /api/reports/xlsx.

The middleware verifies the caller has results.read_school for the school UUID supplied in the header, but buildReportWorkbookBuffer(req.body) receives the JSON body without a demonstrated server-side check that every learner/result/record in the body belongs to that same school and is visible to that caller.

Required direction:
- Treat client-provided report payload as untrusted.
- Validate school ID, record ownership, release state, and permission server-side or construct the report from authorized database reads.
- Never accept a school header as proof that arbitrary body rows belong to that school.
- Add cross-school payload negative tests and ensure unpublished grades are not exposed.

### Finding E — API permission checks are separate from database governance
The middleware checks a permission by reading role definitions and role_permissions, while the database has its own RLS, helper, and SECURITY DEFINER paths. The two systems can drift.

Required direction:
- Establish one authoritative capability contract and tests for DB + API.
- API checks are supplementary and must not replace DB/RPC authorization.
- Ensure owner-issued special permissions and revocation take effect consistently without stale frontend or server-side caches.

## 3. Automation / workflow inventory

The inspected repository tree contains:
- .github/workflows/ci.yml
- .github/workflows/supabase-non-production.yml
- .github/workflows/supabase-local-replay.yml
- No repository cron workflow, scheduled automation, or background-worker entry point was found in the inspected path inventory.

The non-production integration workflow:
- Runs only on explicit workflow_dispatch.
- Requires a project ref and explicit non-production confirmation.
- Requires a dedicated database URL secret.
- Validates the database host/project ref and refuses an already initialized EduCore database.
- Applies migrations 0001–0014 and runs SQL tests 0001–0007.
- Does not target or name the known educore-preview project by default.
- Is not a combined governance/roster/ECR replay and does not validate the current preview snapshot.
- Is a potentially destructive migration runner against its selected fresh test database, but is guarded by manual dispatch and freshness checks. Do not dispatch without explicit authorization and confirmation of the target.

No scheduled or background job caller for the reviewed RPC families was identified in this source inventory.

## 4. Required remediation order

1. Remove platform-role universal permission bypass from API permission evaluation.
2. Add central license gate to API endpoints; coordinate exact semantics with database and Storage.
3. Make non-production bypass local-only and explicitly configured; verify Render preview environment.
4. Validate report payload records against selected school and release state.
5. Add parity tests for API and DB capabilities, including platform-support denial and revoked permission.
6. Search external clients, older deployments, and any undocumented scripts before revoking database RPC EXECUTE.
7. Update the non-production migration workflow only after the canonical combined migration sequence and disposable replay are designed.

## 5. No-change statement

This is a source-level audit only. No code or workflow was changed; no workflow was dispatched; no secrets or environment variables were read or changed; no SQL was run; no hosted database or deployment was modified.


## 6. Existing test confirms the platform bypass is intentional in current code

The current tests/serverAuth.test.ts contains a test named "allows an active platform role without a school permission mapping". It constructs a platform role with an empty role_permissions array and expects membershipHasPermission(..., 'templates.manage') to return true.

This is not merely an untested edge case; the current test suite explicitly locks in the behavior that conflicts with approved governance. When implementation is authorized, replace this expectation with a negative test. Add separate tests for a legitimate school capability, platform operator with no school capability, case-bound support access, and suspended/revoked license.
