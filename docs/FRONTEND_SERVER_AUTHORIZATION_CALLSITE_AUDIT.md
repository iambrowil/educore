# Frontend and Server Authorization Call-Site Audit

**Status:** Read-only source audit; no code or authorization behavior changed.  
**Branch:** `feature/accessible-school-workspace-design`  
**Target source revision inspected:** `921dbe9f0fb4358c3b07a77e929d4b12acb6ec6c` plus this document's follow-up commits  
**Audit date:** 2027-01-03

## 1. Executive summary

The frontend and Express server duplicate authorization decisions in three places:

1. Browser `AuthContext.hasPermission()` calculates permissions from loaded role mappings and grants every permission when any active role is marked `is_platform_role`.
2. Server `membershipHasPermission()` independently calculates permissions and has the same blanket platform-role bypass.
3. Supabase RLS and SECURITY DEFINER helpers enforce database access, with `private.is_super_admin()` supplying another broad bypass.

These are not independent policy systems. They need one agreed authority model and aligned tests. UI gates are presentation controls, not security boundaries; database RLS remains the final guard for direct browser database operations. Express routes that use the service-role client are different: their middleware is the critical gate because service-role operations bypass ordinary RLS.

## 2. Production route structure

In production, `src/App.tsx` renders:
- `ProductionIdentityGate` for all routes except sign-in/password reset.
- An active Supabase Auth session and active profile are required.
- If the user has active school memberships, the app enters `ProductionStaffWorkspace`.
- If the user has no school membership, the app checks for a linked active student record and routes the user to `StudentAcademicRecordsPage`; otherwise it denies access.

In non-production builds, `AppRoutes` uses `SchoolProvider` and the browser-local `SchoolContext` workflows, with `DevAppShell`, local portal routes, and developer tools. This distinction matters: local-preview role behavior is not proof of live Supabase authorization. The legacy local portal should not be used as evidence that the production school authorization model is correct.

## 3. Browser authorization call sites

### 3.1 Central browser permission resolver

File: `src/features/auth/AuthContext.tsx`

- Loads the signed-in profile from `profiles`.
- Loads active `school_memberships` and nested `membership_roles`, `role_definitions`, and `role_permissions`.
- Normalizes active/effective roles and permission codes in the browser.
- `hasPermission(permissionCode)` returns true if the active membership has any role with `is_platform_role=true`, regardless of the requested permission code; otherwise it checks the flattened permission list.
- The role query does not select role `school_id`, `is_system_role`, grant authority, scope, or role assignment provenance.

This is UI gating only for browser routes/components, but it can make all permission-gated UI visible to any user with a platform role. It must not be treated as an authorization decision. It also needs to be aligned with the approved platform-operator separation model.

### 3.2 Production routes and navigation

Files:
- `src/pages/ProductionStaffWorkspace.tsx`
- `src/data/navigation.ts`

Current route permission definitions:
- `/academic`: `academics.read`
- `/announcements`: `academics.read` or `school.manage`
- `/policies`: `policies.read`

The Academic Structure page separately gates editing with `academics.manage`; learner LRN read/manage use `students.read_lrn` and `students.manage_lrn`; teacher invitations use `memberships.manage`.

The Policy Registry page gates draft creation with `policies.manage`. Announcements gate publishing with `school.manage` or `academics.manage`. The route and action checks are intentionally different, but the permission names and authority levels must be included in the final grant-authority matrix.

The navigation is not a security boundary. Route guards and action-level UI gates are UX controls; the underlying RLS policies and server middleware must independently reject unauthorized requests.

### 3.3 Direct browser database operations

**Academic structure service** — `src/features/academic/academicService.ts`

Direct table reads/writes include school years, academic periods, grade levels, curricula, curriculum versions, learning areas, teacher profiles, sections, class offerings, student profiles, section enrollments, and subject enrollments. Direct writes rely on table RLS and constraints.

Direct RPC calls found in the service:
- `create_student_enrollment`
- `assign_existing_student_to_section`
- `transfer_student_section`
- `record_student_progression`
- `record_student_progression_batch`

These RPCs are called from academic workflows and directly depend on the server-side authorization model. Their actor checks, tenant scoping, and role semantics must be regression-tested when central helpers change.

**Policy Registry** — `src/pages/ProductionPoliciesPage.tsx`
- Reads `grading_policies`.
- Inserts school-scoped draft policy rows directly from the browser.
- UI gate: `policies.manage`.
- Database policy must enforce the same authority independently.

**Announcements** — `src/pages/ProductionAnnouncementsPage.tsx`
- Reads `school_announcements`.
- Inserts announcement rows directly from the browser.
- UI gate: `school.manage` or `academics.manage`.
- Database policy must enforce the intended publisher authority independently.

**Auth profile update** — `src/features/auth/AuthContext.tsx`
- Updates only the signed-in user's `profiles.display_name`.
- Database policy/trigger must continue to prevent updates to administrative identity fields.

**Student identity lookup** — `src/App.tsx`
- For users without staff memberships, queries active `student_profiles` linked by `auth_user_id`.
- This relies on student-self RLS; the query is not a substitute for that policy.

No browser RPC should be assumed safe merely because its button or route is hidden. The RPC itself must validate actor, school, target record, effective dates, and operation-specific authority.

## 4. Server API authorization call sites

### 4.1 `requireSchoolPermission()`

File: `server/auth.ts`

Production API middleware:
- Requires a bearer Supabase JWT and a UUID `X-EduCore-School-Id`.
- Verifies the JWT with Supabase Auth.
- Loads an active profile.
- Loads an active school membership for the selected school and requires the school to be active.
- Checks effective membership and role dates plus active role mappings.

Important issue: `membershipHasPermission()` returns true for any role marked `is_platform_role`, regardless of the requested permission. This duplicates the browser bypass. The helper also resolves permission codes from the nested role mappings rather than a canonical grant-authority/scope decision.

### 4.2 `requirePlatformSuperAdmin()`

File: `server/auth.ts`

- Requires a valid bearer JWT and active profile.
- Searches the user's active school memberships for a global platform role.
- Sets `res.locals.platformOperatorId` only after the check.
- The check requires `is_platform_role=true` and `role_definitions.school_id IS NULL`, but does not check `role_key='super_admin'` or a dedicated platform-operator registry.
- Platform operator identity is therefore coupled to an active school membership.

This conflicts with the approved target: platform operator identity must be independent of school membership, and support access must be separately case-bound. Do not simply loosen this middleware; replace its identity source with the approved platform authority registry.

### 4.3 Service-role routes

File: `server.ts`

| Route | Middleware / permission | Service-role action | Audit concern |
|---|---|---|---|
| `POST /api/platform/legacy-batch-dispositions` | `requirePlatformSuperAdmin()` | Calls `dispose_legacy_grade_batches` with verified actor ID | Preserve named operator, reason, batch review, append-only disposition |
| `POST /api/platform/legacy-batch-disposition-corrections` | `requirePlatformSuperAdmin()` | Calls `record_legacy_batch_disposition_correction` | Preserve separate audited correction record; no reversal |
| `POST /api/admin/teachers/invite` | `requireSchoolPermission('memberships.manage', true)` | Calls `provisionTeacherAccount()` | Service-role writes bypass RLS; current permission is too broad for the approved role lifecycle |
| `POST /api/admin/students/invite` | `requireSchoolPermission('academics.manage', true)` | Calls `provisionStudentAccount()` | Service-role links an existing learner record to an invited auth user; requires narrow school/record binding and explicit authority |

The two platform routes correctly derive actor identity from verified middleware and do not accept an actor ID from the browser. Their identity middleware still needs the independent platform-operator model.

### 4.4 Teacher provisioning bypasses ordinary RLS

Files:
- `server/memberProvisioning.ts`
- `server.ts`

`provisionTeacherAccount()` uses a service-role client to:
1. Find the global Teacher role.
2. Invite a user through Supabase Auth.
3. Insert a `profiles` row.
4. Insert `school_memberships`.
5. Insert `membership_roles`.
6. Insert `teacher_profiles`.

On failure, its rollback directly deletes partially created teacher, membership-role, membership, profile, and Auth user rows.

This is a privileged server workflow, not an ordinary browser insert. Its current guard is the broad `memberships.manage` permission, which is also implicated in the legacy Admin appointment/membership escalation findings. It must be replaced with a narrow invitation/acceptance workflow that:
- checks the selected school and caller's specific onboarding authority;
- prevents Admin/Owner role assignment through the Teacher invitation path;
- creates an invitation and pending membership state rather than granting unrestricted active membership prematurely, if required by the approved invitation lifecycle;
- records actor, target, school, invitation, and result in an audit trail;
- avoids unreviewed hard deletion of governance/history records on rollback;
- uses atomic database operations or a dedicated narrowly scoped RPC where practical.

Do not remove this route without a replacement: teacher onboarding is a required school workflow.

### 4.5 Student portal provisioning

Files:
- `server/studentProvisioning.ts`
- `server.ts`

The student invitation route requires `academics.manage`. The provisioning function first fetches an active student record by both student ID and school ID, rejects missing/inactive/already-linked records, invites the user, creates a profile, and links `student_profiles.auth_user_id`. It does not create staff membership or role grants.

This is narrower than teacher provisioning, but it still uses the service-role client. Keep the school/record binding, ensure the server guard is backed by an explicit approved capability, and audit invitation/linking outcomes. Test cross-school IDs and already-linked records.

### 4.6 Retired routes

File: `server.ts`

- `POST /api/teacher/gradebook/submit` returns HTTP 410 and states that score entry/grade calculation are retired.
- `POST /api/reports/xlsx` returns HTTP 410 because browser-supplied worksheet rows are not an authorized export source.
- Unknown API routes return JSON 404.

These are aligned with the approved product direction and export restriction. Keep them retired until a new ECR workflow and server-built authorized export are separately approved and implemented.

## 5. Legacy local identity and developer mode

Files:
- `src/features/school/SchoolContext.tsx`
- `src/features/school/DeveloperContext.tsx`
- `src/App.tsx`

The non-production app uses browser-local school users and local persistence. Its `isAdmin` checks and local role updates are not production authorization. The hidden Developer Mode passcode endpoints are developer tooling, not school membership authorization, and must not become a bypass for school RPCs or school records.

Production identity is Supabase-backed and uses the ProductionIdentityGate path. Keep this boundary explicit in testing and preview interpretation.

## 6. Test coverage gaps

Existing tests:
- `tests/serverAuth.test.ts` tests date-effective permissions and platform role helpers.
- `tests/memberProvisioning.test.ts` primarily tests teacher invitation input validation.
- `tests/studentProvisioning.test.ts` tests invalid/missing/already-linked learner handling.
- `tests/apiGuards.test.ts` tests rate limiting, concurrency gates, and export payload limits.
- Academic SQL tests cover enrollment/progression RPCs and tenant isolation in the database test suite.

Important gap: `tests/serverAuth.test.ts` explicitly asserts that an active global platform role grants `templates.manage` without a school permission mapping. That test codifies the current blanket platform-role bypass and must be changed when the approved independent platform-operator design is implemented. Add negative tests proving:
- a platform operator with no school membership cannot read/write school data by default;
- a platform operator cannot satisfy ordinary school permissions solely through platform status;
- only a specific case-bound support grant permits the approved school/resource/action and expires/revokes correctly;
- a non-super-admin platform role does not accidentally qualify as the legacy super-admin;
- custom roles cannot grant Owner-only/platform-only capabilities;
- service-role API routes reject unauthorized school, membership, role, and record combinations.

Additional gaps:
- No direct AuthContext permission-resolver tests were identified in the inspected test set.
- No end-to-end test currently ties browser UI gates, Express middleware, and database RLS to the same permission matrix.
- Teacher provisioning tests do not verify the full successful lifecycle, role assignment boundaries, audit events, or rollback invariants.
- API middleware tests do not currently exercise JWT verification, cross-school selection, expired membership, or platform identity decoupling end-to-end.

## 7. Prioritized findings

| Priority | Finding | Required direction |
|---|---|---|
| Critical | Browser and server permission resolvers both treat any platform role as all permissions | Replace blanket bypass; align with DB and Owner/platform grant authority |
| Critical | Platform operator identity depends on active school membership and role flag, not independent registry | Implement separate platform identity and case-bound support grants |
| Critical | Teacher provisioning uses service-role direct writes behind broad `memberships.manage` | Replace with narrow, audited invitation/acceptance workflow |
| High | Student invitation uses service-role writes behind `academics.manage` | Confirm approved authority and add route-level negative tests/audit |
| High | UI route/action permissions are separately hardcoded from database authority | Create a canonical permission matrix and test all layers |
| High | No cross-layer test proves frontend, API, and RLS decisions match | Add integration matrix covering Owner/Admin/Teacher/Coordinator/Student/platform/support |
| Medium | Local SchoolContext role checks can be confused with production access in preview | Keep environment boundary explicit; never use local-preview behavior as DB proof |
| Medium | Trigger functions report anon/authenticated EXECUTE even though they are trigger-only | Include in function ACL cleanup; verify no legitimate API call depends on direct EXECUTE |

## 8. Recommended implementation order

1. Agree and encode the canonical authority matrix (Owner, ordinary Admin, delegated Admin, Teacher, Coordinator, platform operator, support case).
2. Add dedicated platform-operator identity and case-bound support grant model.
3. Replace broad school permission helper semantics and both browser/server blanket platform bypasses together, with regression tests.
4. Replace broad `memberships.manage` teacher provisioning with a narrow audited workflow; preserve onboarding capability.
5. Constrain student invitation with an explicit approved permission and audit.
6. Align route/navigation/action permission definitions to the canonical matrix.
7. Add integration tests spanning browser gate, API middleware, RPC/RLS, Storage, and service-role routes.
8. Only then introduce ECR-specific schema/RPC/storage workflows.

**Boundary:** This document is source analysis and recommendations only. No source code, migration, database, privilege, service, or deployment changes were made.
